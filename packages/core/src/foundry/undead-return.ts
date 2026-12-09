import { MODULE_ID } from "../constants.ts";
import { NECROPOLIS } from "../domain/faerun-rooms.ts";
import { roomKind } from "../domain/room-kind.ts";
import {
  addReturns,
  passReturnDays,
  readReturns,
  rejoining,
  RETURN_DAYS,
} from "../domain/undead-returns.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { buryDefenders, type DefenderSlot } from "./defenders.ts";
import { replacement } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { createSerializer } from "./serial.ts";
import { defenderActor } from "./staff.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * The Red Wizard Necropolis's undead defenders coming back
 * (docs/PLAN-FAERUN-ROOMS.md 3.5), on the active GM's client, in the GM's
 * chunk: each of the module's undead defenders destroyed is recorded on
 * the bastion with 14 days to go; at none left it takes its place again
 * if the room is open and has one free, else it is gone for good. Only
 * the module's own undead actor comes back, never one placed by hand.
 */

/**
 * Losses and days passing change a bastion's returns one after the
 * other, as visits do (`circle.ts`): a write must not bring back what
 * the other took off.
 */
const returnWrites = createSerializer();

const T = `${MODULE_ID}.faerun.undead`;
const RETURNS = `flags.${MODULE_ID}.${FLAG.undeadReturns}`;

/** The uuid of the bastion's undead actor, if it is the character's. */
function undeadUuid(
  bastion: ActorDocument,
  character: ActorDocument,
  port: FoundryPort,
): string | undefined {
  const id = flag(bastion, FLAG.undeadActor);
  const actor = typeof id === "string" ? port.getActor(id) : undefined;
  return actor && flag(actor, FLAG.owner) === character.uuid
    ? actor.uuid
    : undefined;
}

/**
 * The module's undead defenders among the dead, counted by Necropolis;
 * read before the dead leave their slots.
 */
function undeadLosses(
  dead: readonly DefenderSlot[],
  bastion: ActorDocument,
  port: FoundryPort,
): ReadonlyMap<FacilityItem, number> {
  const undead = (slot: DefenderSlot): boolean => {
    const { facility, index } = slot;
    const character = facility.parent;
    const uuid = character ? undeadUuid(bastion, character, port) : undefined;
    return (
      uuid !== undefined &&
      roomKind(facility) === NECROPOLIS &&
      facility.system.defenders?.value[index] === uuid
    );
  };
  return dead
    .filter(undead)
    .reduce(
      (counts, { facility }) =>
        new Map(counts).set(facility, (counts.get(facility) ?? 0) + 1),
      new Map<FacilityItem, number>(),
    );
}

/** Records the losses, 14 days each; returns lines for the card. */
async function recordReturns(
  bastion: ActorDocument,
  losses: ReadonlyMap<FacilityItem, number>,
  port: FoundryPort,
): Promise<readonly string[]> {
  if (losses.size === 0) return [];
  await returnWrites(bastion.uuid, async () => {
    const returns = readReturns(flag(bastion, FLAG.undeadReturns));
    await bastion.update(
      Object.fromEntries(
        [...losses].map(([room, count]) => [
          `${RETURNS}.${room.id}`,
          addReturns(returns, room.id, count),
        ]),
      ),
    );
  });
  return [...losses].map(([room, count]) =>
    port.localize(`${T}.lost`, {
      count: String(count),
      facility: room.name,
      days: String(RETURN_DAYS),
    }),
  );
}

/**
 * Takes the dead out of their rooms (`buryDefenders`); the module's
 * undead defenders among them are recorded to come back. Apart from
 * `defenders.ts`, which the event dialogs' chunk loads too. Returns the
 * card's lines about those coming back.
 */
export async function buryAndRecord(
  dead: readonly DefenderSlot[],
  bastion: ActorDocument,
  port: FoundryPort,
): Promise<readonly string[]> {
  const losses = undeadLosses(dead, bastion, port);
  await buryDefenders(dead, port);
  return recordReturns(bastion, losses, port);
}

/** Those due take their places again, as far as the room allows. */
async function rise(
  character: ActorDocument,
  bastion: ActorDocument,
  room: FacilityItem,
  due: number,
  deps: CircleDeps,
): Promise<void> {
  const value = room.system.defenders?.value ?? [];
  const free = (room.system.defenders?.max ?? 0) - value.length;
  const back = rejoining(due, { open: !room.system.disabled, free });
  if (back > 0) {
    const actor = await defenderActor(character, bastion, deps.port, true);
    const added = Array.from({ length: back }, () => actor.uuid);
    await room.update({ "system.defenders.value": [...value, ...added] });
  }
  const facility = plainName(room.name);
  const lines = [
    ...(back > 0 ? [["back", back] as const] : []),
    ...(due > back ? [["gone", due - back] as const] : []),
  ].map(([key, count]) =>
    deps.port.localize(`${T}.${key}`, { count: String(count), facility }),
  );
  await deps.port.createChatMessage(
    cardData(character, room.name, lines, deps, "necropolis"),
  );
}

/** A room that is still the character's Necropolis. */
function necropolisOf(
  character: ActorDocument,
  id: string,
): FacilityItem | undefined {
  const item = character.items.get(id);
  return isFacility(item) && roomKind(item) === NECROPOLIS ? item : undefined;
}

async function takeDays(
  character: ActorDocument,
  bastion: ActorDocument,
  days: number,
): Promise<Readonly<Record<string, number>>> {
  const raw = flag(bastion, FLAG.undeadReturns);
  const { kept, due } = passReturnDays(readReturns(raw), days);
  // Written whole: rooms with none left, gone or malformed drop out.
  const left = Object.entries(kept).filter(([id]) =>
    necropolisOf(character, id),
  );
  await bastion.update({ [RETURNS]: replacement(Object.fromEntries(left)) });
  return due;
}

/**
 * Days passed at the start of an advance: each undead coming back loses
 * them; those with none left rise, one card per room.
 */
export async function passReturns(
  character: ActorDocument,
  bastion: ActorDocument,
  days: number,
  deps: CircleDeps,
): Promise<void> {
  if (!Number.isFinite(days) || days < 1) return;
  await returnWrites(bastion.uuid, async () => {
    const due = await takeDays(character, bastion, days);
    for (const [id, count] of Object.entries(due)) {
      const room = necropolisOf(character, id);
      if (room) await rise(character, bastion, room, count, deps);
    }
  });
}
