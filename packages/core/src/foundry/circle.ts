import { MODULE_ID } from "../constants.ts";
import {
  CIRCLE_ROLL,
  circleCasterCame,
  passVisitDays,
  spellLevelCap,
  VISIT_DAYS,
} from "../domain/visit.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { FLAG, readBastionVisits } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import { createSerializer } from "./serial.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { deletion } from "./deletion.ts";

/**
 * The Teleportation Circle's visiting caster (docs/PLAN.md 8.6), on the
 * active GM's client, in the GM's services chunk: the recruit's roll, the
 * visit's days, and its end. Each change comes with a card whispered to
 * the owners and the GMs. None of it takes the character's queue: the
 * callers already hold it, or must not (an attack inside a request).
 */

/**
 * Days passing and an attack change a bastion's visits one after the
 * other. Foundry changes a document only once the server answers, so
 * without this, days could be counted on a visit an attack is ending,
 * and the write would bring it back.
 */
const visitWrites = createSerializer();

export interface CircleDeps {
  readonly port: FoundryPort;
  /** The character's owners and the GMs, for whispers. */
  readonly recipients: (character: ActorDocument) => readonly string[];
}

const T = `${MODULE_ID}.circle`;
const VISITS = `flags.${MODULE_ID}.${FLAG.visits}`;

/**
 * A name users chose, without the characters Foundry's enrichers read
 * (`[[/r 1d20]]`, `@UUID[...]{...}`, `@Embed[...]`), for a card's text.
 */
export const plainName = (name: string): string =>
  name.replace(/[[\]{}@]/g, "");

/**
 * A card from the room, whispered to the owners and the GMs; lines
 * escaped, the names in them made plain by the caller. `extra` adds to
 * the card's module flags (a research request's id).
 */
export function cardData(
  character: ActorDocument,
  room: string,
  lines: readonly string[],
  deps: CircleDeps,
  kind = "circle",
  extra: Readonly<Record<string, string>> = {},
): object {
  const body = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  return {
    speaker: { actor: character.id, alias: plainName(room) },
    whisper: [...deps.recipients(character)],
    content: `<div class="immersive-bastions-card">${body}</div>`,
    flags: {
      [MODULE_ID]: { [FLAG.card]: kind, actorUuid: character.uuid, ...extra },
    },
  };
}

function cameLines(
  character: ActorDocument,
  data: Readonly<Record<string, string>>,
  port: FoundryPort,
): readonly string[] {
  const level = spellLevelCap(character.system.details?.level ?? 1);
  return [
    port.localize(`${T}.came`, { ...data, days: String(VISIT_DAYS) }),
    port.localize(`${T}.offer`, {
      level: String(level),
      owner: plainName(character.name),
    }),
  ];
}

/**
 * A finished recruit: the item's die; on an even roll a caster visits
 * for 14 days, replacing a visit already running. The card posts even
 * when there is no bastion actor to record the visit on.
 */
export async function circleDone(
  facility: FacilityItem,
  deps: CircleDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const { total } = await deps.port.roll(CIRCLE_ROLL);
  const data = { room: plainName(facility.name), roll: String(total) };
  const came = circleCasterCame(total);
  if (came)
    await findBastionActor(character, deps.port)?.setFlag(
      MODULE_ID,
      `${FLAG.visits}.${facility.id}`,
      { daysLeft: VISIT_DAYS },
    );
  const lines = came
    ? cameLines(character, data, deps.port)
    : [deps.port.localize(`${T}.none`, data)];
  await deps.port.createChatMessage(
    cardData(character, facility.name, lines, deps),
  );
}

/** A card for each visit that ended, naming its room; gone rooms get none. */
async function tellEnded(
  character: ActorDocument,
  facilityIds: readonly string[],
  key: string,
  deps: CircleDeps,
): Promise<void> {
  for (const id of facilityIds) {
    const room = character.items.get(id)?.name;
    if (room === undefined) continue;
    const line = deps.port.localize(`${T}.${key}`, { room: plainName(room) });
    await deps.port.createChatMessage(cardData(character, room, [line], deps));
  }
}

/**
 * Days passed at the start of an advance: each visit loses them, in one
 * update (Foundry merges flags, so ended visits are removed by key); a
 * visit with none left ends with a card.
 */
export async function passVisits(
  character: ActorDocument,
  bastion: ActorDocument,
  days: number,
  deps: CircleDeps,
): Promise<void> {
  if (!Number.isFinite(days) || days < 1) return;
  await visitWrites(bastion.uuid, () =>
    takeDays(character, bastion, days, deps),
  );
}

/**
 * Visits read in turn, once an attack's removal has landed, so only
 * visits still there are written.
 */
async function takeDays(
  character: ActorDocument,
  bastion: ActorDocument,
  days: number,
  deps: CircleDeps,
): Promise<void> {
  const { kept, ended } = passVisitDays(readBastionVisits(bastion), days);
  if (ended.length === 0 && Object.keys(kept).length === 0) return;
  await bastion.update({
    ...Object.fromEntries(ended.map((id) => [`${VISITS}.${id}`, deletion()])),
    ...Object.fromEntries(
      Object.entries(kept).map(([id, visit]) => [
        `${VISITS}.${id}.daysLeft`,
        visit.daysLeft,
      ]),
    ),
  });
  await tellEnded(character, ended, "left", deps);
}

/** An attack: every caster leaves at once, each with a card. */
export function endVisits(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: CircleDeps,
): Promise<void> {
  return visitWrites(bastion.uuid, async () => {
    const ended = Object.keys(readBastionVisits(bastion));
    if (ended.length === 0) return;
    await bastion.unsetFlag(MODULE_ID, FLAG.visits);
    await tellEnded(character, ended, "attacked", deps);
  });
}
