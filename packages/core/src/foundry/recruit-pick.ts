import { MODULE_ID } from "../constants.ts";
import {
  checkCreature,
  creaturePrice,
  creatureSpace,
  crLabel,
  CREATURE_SIZES,
  MAX_CREATURE_CR,
  MENAGERIE,
  spaceLeft,
} from "../domain/menagerie.ts";
import type { RecruitChoice } from "../domain/recruit.ts";
import { housedAfter, type RecruitsAhead } from "../domain/recruit-ahead.ts";
import { WAR_ROOM } from "../domain/war-room.ts";
import type { QueuedRecruit } from "../domain/week-plan.ts";
import type { HookBus } from "./completions.ts";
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

export type { PickDeps } from "./recruit-issue.ts";

/**
 * The pickers of recruit orders that bring someone in: the Menagerie's
 * creature, from dnd5e's Compendium Browser, and the War Room's troops
 * (troop-pick.ts). See recruit-issue.ts for how the order is then issued.
 */

const T = `${MODULE_ID}.menagerie`;
const QUEUE = `${MODULE_ID}.plan.recruit`;
const QUARTERS_PER_LARGE = 4;

/** The browser shows only creatures the Menagerie can house and price. */
export const CREATURE_FILTERS = {
  filters: {
    locked: {
      documentClass: "Actor",
      types: new Set(["npc"]),
      additional: {
        cr: { min: 0, max: MAX_CREATURE_CR },
        size: Object.fromEntries(CREATURE_SIZES.map((s) => [s, 1])),
      },
    },
  },
};

function confirmText(
  name: string,
  size: string,
  cr: number,
  left: number,
  port: FoundryPort,
): string {
  return port.localize(`${T}.confirm.text`, {
    name,
    size: port.localize(`${T}.size.${size}`),
    cr: crLabel(cr),
    gold: String(creaturePrice(cr) ?? 0),
    large: String(Math.floor(left / QUARTERS_PER_LARGE)),
    small: String(left),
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
  const housed = housedAfter(housedSizes(facility, port), how.ahead);
  if (spaceLeft(housed) < 1) {
    port.notify("warn", port.localize(`${T}.refusal.space`));
    return null;
  }
  const uuid = await deps.browseActor(CREATURE_FILTERS);
  if (!uuid) return null;
  const source = (await port.fromUuid(uuid)) as { name?: unknown } | null;
  const { size, cr } = creatureTraits(source);
  const refusal = checkCreature({ size, cr }, housed);
  if (refusal || typeof size !== "string" || typeof cr !== "number") {
    port.notify("warn", port.localize(`${T}.refusal.${refusal ?? "size"}`));
    return null;
  }
  const name = typeof source?.name === "string" ? source.name : "";
  const left = spaceLeft(housed) - (creatureSpace(size) ?? 0);
  const title = how.queue ? `${QUEUE}.creatureTitle` : `${T}.confirm.title`;
  const text = confirmText(name, size, cr, left, port);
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
  const costs = {
    days: deps.port.turnDays(),
    gold: creaturePrice(choice.cr) ?? 0,
  };
  await issueChosen(activity, facility, choice, costs, deps.port);
}

/**
 * A Menagerie's creature or the War Room's troops for the week plan,
 * chosen in the same dialogs, once those ahead have come (docs/PLAN.md
 * 8.1); nothing is issued. Null when cancelled or refused.
 */
export function chooseRecruit(
  facility: FacilityItem,
  deps: ChooseDeps,
  ahead: RecruitsAhead,
): Promise<QueuedRecruit | null> {
  const how: ChooseHow = { ahead, queue: true };
  return roomKind(facility) === MENAGERIE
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
  return roomKind(facility) === MENAGERIE
    ? pickCreature(activity, facility, deps)
    : pickTroops(activity, facility, deps);
}

/** Stops a Menagerie's or War Room's recruit order to pick its recruit first. */
export function installRecruitPicker(hooks: HookBus, deps: PickDeps): void {
  hooks.on("dnd5e.preUseActivity", (activity: RecruitActivity) => {
    const facility = facilityOf(activity);
    if (!facility || activity.order !== "recruit") return undefined;
    const subtype = roomKind(facility);
    const picked = subtype === MENAGERIE || (subtype === WAR_ROOM && deps.ask);
    if (!picked || takePass(facility)) return undefined;
    if (picking.has(facility.uuid)) return false;
    picking.add(facility.uuid);
    pickFor(activity, facility, deps)
      .catch(deps.onError)
      .finally(() => picking.delete(facility.uuid));
    return false;
  });
}
