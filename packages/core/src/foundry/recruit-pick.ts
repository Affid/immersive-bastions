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
import { WAR_ROOM } from "../domain/war-room.ts";
import type { HookBus } from "./completions.ts";
import { creatureTraits, housedSizes } from "./creatures.ts";
import { facilityOf } from "./orders.ts";
import type { FoundryPort } from "./port.ts";
import {
  hasPass,
  issueChosen,
  type PickDeps,
  type RecruitActivity,
} from "./recruit-issue.ts";
import { pickTroops } from "./troop-pick.ts";
import type { FacilityItem } from "./types.ts";

export type { PickDeps } from "./recruit-issue.ts";

/**
 * The pickers of recruit orders that bring someone in: the Menagerie's
 * creature, from dnd5e's Compendium Browser, and the War Room's troops
 * (troop-pick.ts). See recruit-issue.ts for how the order is then issued.
 */

const T = `${MODULE_ID}.menagerie`;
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

async function pickCreature(
  activity: RecruitActivity,
  facility: FacilityItem,
  deps: PickDeps,
): Promise<void> {
  const { port } = deps;
  const housed = housedSizes(facility, port);
  if (spaceLeft(housed) < 1) {
    port.notify("warn", port.localize(`${T}.refusal.space`));
    return;
  }
  const uuid = await deps.browseActor(CREATURE_FILTERS);
  if (!uuid) return;
  const source = (await port.fromUuid(uuid)) as { name?: unknown } | null;
  const { size, cr } = creatureTraits(source);
  const refusal = checkCreature({ size, cr }, housed);
  if (refusal || typeof size !== "string" || typeof cr !== "number") {
    port.notify("warn", port.localize(`${T}.refusal.${refusal ?? "size"}`));
    return;
  }
  const name = typeof source?.name === "string" ? source.name : "";
  const left = spaceLeft(housed) - (creatureSpace(size) ?? 0);
  const text = confirmText(name, size, cr, left, port);
  if (!(await deps.confirm(port.localize(`${T}.confirm.title`), text))) return;
  const choice: RecruitChoice = {
    kind: "creature",
    sourceUuid: uuid,
    name,
    size,
    cr,
  };
  await issueChosen(activity, facility, choice, {
    days: port.turnDays(),
    gold: creaturePrice(cr) ?? 0,
  });
}

/** Stops a Menagerie's or War Room's recruit order to pick its recruit first. */
export function installRecruitPicker(hooks: HookBus, deps: PickDeps): void {
  hooks.on("dnd5e.preUseActivity", (activity: RecruitActivity) => {
    const facility = facilityOf(activity);
    if (!facility || activity.order !== "recruit") return undefined;
    if (hasPass(facility)) return undefined;
    const subtype = facility.system.type.subtype;
    if (subtype === MENAGERIE)
      pickCreature(activity, facility, deps).catch(deps.onError);
    else if (subtype === WAR_ROOM && deps.ask)
      pickTroops(activity, facility, deps).catch(deps.onError);
    else return undefined;
    return false;
  });
}
