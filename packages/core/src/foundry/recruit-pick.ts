import { MODULE_ID } from "../constants.ts";
import {
  checkCreature,
  creatureCost,
  creatureRoom,
  creatureSpace,
  crLabel,
  MENAGERIE_ROOM,
  spaceLeft,
  type CreatureRoom,
} from "../domain/menagerie.ts";
import { CONSTRUCT_FORGE } from "../domain/khorvaire-rooms.ts";
import { recruitCosts, type RecruitChoice } from "../domain/recruit.ts";
import { housedAfter, type RecruitsAhead } from "../domain/recruit-ahead.ts";
import { WAR_ROOM } from "../domain/war-room.ts";
import type { QueuedRecruit } from "../domain/week-plan.ts";
import type { HookBus } from "./completions.ts";
import { chooseConstruct, pickConstruct } from "./construct-pick.ts";
import { creatureTraits, housedSizes } from "./creatures.ts";
import { facilityOf } from "./orders.ts";
import type { FoundryPort } from "./port.ts";
import {
  issueChosen,
  takePass,
  TO_ISSUE,
  type ChooseDeps,
  type ChooseHow,
  type PickDeps,
  type RecruitActivity,
} from "./recruit-issue.ts";
import { chooseTroops, pickTroops } from "./troop-pick.ts";
import type { FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";
import { goldText } from "./html.ts";

export type { PickDeps } from "./recruit-issue.ts";

/**
 * The pickers of recruit orders that bring someone in: the Menagerie's
 * creature, from dnd5e's Compendium Browser, the Construct Forge's
 * construct (construct-pick.ts) and the War Room's troops
 * (troop-pick.ts). See recruit-issue.ts for how the order is then issued.
 */

const T = `${MODULE_ID}.menagerie`;
const QUEUE = `${MODULE_ID}.plan.recruit`;

const pick = (keys: readonly string[]) =>
  Object.fromEntries(keys.map((key) => [key, 1]));

/** The browser shows only creatures the room can house (and price). */
function filtersFor(room: CreatureRoom) {
  return {
    filters: {
      locked: {
        documentClass: "Actor",
        types: new Set(["npc"]),
        additional: {
          cr: { min: 0, max: room.maxCr },
          size: pick(Object.keys(room.units)),
          ...(room.types ? { type: pick(room.types) } : {}),
        },
      },
    },
  };
}

export const CREATURE_FILTERS = filtersFor(MENAGERIE_ROOM);

function confirmText(
  creature: {
    readonly name: string;
    readonly size: string;
    readonly cr: number;
  },
  room: CreatureRoom,
  left: number,
  port: FoundryPort,
): string {
  const { name, size, cr } = creature;
  const s = `${MODULE_ID}.${room.strings}`;
  return port.localize(`${s}.confirm.text`, {
    name,
    size: port.localize(`${T}.size.${size}`),
    cr: crLabel(cr),
    gold: goldText(creatureCost(cr, room) ?? 0),
    large: String(Math.floor(left / room.large)),
    small: String(Math.floor(left / (room.units.med ?? 1))),
    // The Grove's creatures, as Heroes of Faerûn lists them (8.13).
    ...(room.types ? { list: port.localize(`${s}.list`) } : {}),
  });
}

type CreatureChoice = Extract<RecruitChoice, { readonly kind: "creature" }>;

/**
 * A creature from dnd5e's browser that fits once those ahead have come,
 * confirmed with its price; null when cancelled or refused.
 */
async function chooseCreature(
  facility: FacilityItem,
  deps: ChooseDeps,
  how: ChooseHow = TO_ISSUE,
): Promise<CreatureChoice | null> {
  const { port } = deps;
  const room = creatureRoom(roomKind(facility)) ?? MENAGERIE_ROOM;
  const housed = housedAfter(housedSizes(facility, port), how.ahead);
  const refused = (why: string): null => {
    port.notify(
      "warn",
      port.localize(`${MODULE_ID}.${room.strings}.refusal.${why}`),
    );
    return null;
  };
  if (spaceLeft(housed, room) < 1) return refused("space");
  const uuid = await deps.browseActor(filtersFor(room));
  if (!uuid) return null;
  const source = (await port.fromUuid(uuid)) as { name?: unknown } | null;
  const traits = creatureTraits(source);
  const { size, cr } = traits;
  const refusal = checkCreature(traits, housed, room);
  if (refusal || typeof size !== "string" || typeof cr !== "number")
    return refused(refusal ?? "size");
  const name = typeof source?.name === "string" ? source.name : "";
  const left = spaceLeft(housed, room) - (creatureSpace(size, room) ?? 0);
  const title = how.queue ? `${QUEUE}.creatureTitle` : `${T}.confirm.title`;
  const text = confirmText({ name, size, cr }, room, left, port);
  if (!(await deps.confirm(port.localize(title), text))) return null;
  return { kind: "creature", sourceUuid: uuid, name, size, cr };
}

async function pickCreature(
  activity: RecruitActivity,
  facility: FacilityItem,
  deps: PickDeps,
): Promise<void> {
  const choice = await chooseCreature(facility, deps);
  if (!choice) return;
  const costs = recruitCosts(roomKind(facility), choice, deps.port.turnDays());
  await issueChosen(activity, facility, choice, costs, deps.port);
}

/**
 * A Menagerie's creature, a construct or the War Room's troops for the
 * week plan, chosen in the same dialogs, once those ahead have come
 * (docs/PLAN.md 8.1); nothing is issued. Null when cancelled or refused.
 */
export function chooseRecruit(
  facility: FacilityItem,
  deps: ChooseDeps,
  ahead: RecruitsAhead,
): Promise<QueuedRecruit | null> {
  const how: ChooseHow = { ahead, queue: true };
  if (roomKind(facility) === CONSTRUCT_FORGE)
    return chooseConstruct(facility, deps);
  return creatureRoom(roomKind(facility))
    ? chooseCreature(facility, deps, how)
    : chooseTroops(facility, deps, how);
}

/** Facilities whose picker is open, so a double click opens one. */
const picking = new Set<string>();

function pickFor(
  activity: RecruitActivity,
  facility: FacilityItem,
  deps: PickDeps,
): Promise<void> {
  if (roomKind(facility) === CONSTRUCT_FORGE)
    return pickConstruct(activity, facility, deps);
  return creatureRoom(roomKind(facility))
    ? pickCreature(activity, facility, deps)
    : pickTroops(activity, facility, deps);
}

/** Whether the room's recruit is picked first, with the dialogs at hand. */
function picksFirst(subtype: string, deps: PickDeps): boolean {
  if (subtype === CONSTRUCT_FORGE) return deps.outcomeAsk !== undefined;
  return (
    creatureRoom(subtype) !== undefined ||
    (subtype === WAR_ROOM && deps.ask !== undefined)
  );
}

/** Stops a creature room's or War Room's recruit order to pick its recruit first. */
export function installRecruitPicker(hooks: HookBus, deps: PickDeps): void {
  hooks.on("dnd5e.preUseActivity", (activity: RecruitActivity) => {
    const facility = facilityOf(activity);
    if (!facility || activity.order !== "recruit") return undefined;
    const picked = picksFirst(roomKind(facility), deps);
    if (!picked || takePass(facility)) return undefined;
    if (picking.has(facility.uuid)) return false;
    picking.add(facility.uuid);
    pickFor(activity, facility, deps)
      .catch(deps.onError)
      .finally(() => picking.delete(facility.uuid));
    return false;
  });
}
