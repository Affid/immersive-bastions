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
import type { HookBus } from "./completions.ts";
import { creatureTraits, housedSizes } from "./creatures.ts";
import { FLAG } from "./flags.ts";
import { facilityOf, type OrderActivity } from "./orders.ts";
import type { FoundryPort } from "./port.ts";
import type { FacilityItem } from "./types.ts";

/**
 * Recruit orders that bring someone in (docs/PLAN.md, 8.4): the choice is
 * made before the order is issued, so its cost is known. dnd5e's own use
 * is stopped, the choice is saved on the facility, and the order is then
 * issued through `use()` without dnd5e's dialog, with a one-time pass, so
 * the module's vetoes, limits and payment run as for any order.
 */

export interface PickDeps {
  readonly port: FoundryPort;
  readonly onError: (error: unknown) => void;
  /** dnd5e's Compendium Browser in selection mode: one uuid, or null. */
  readonly browseActor: (options: object) => Promise<string | null>;
  /** Foundry's yes/no dialog. */
  readonly confirm: (title: string, text: string) => Promise<boolean>;
}

interface Usable {
  use(usage: object, dialog: object, message: object): Promise<unknown>;
}

type RecruitActivity = OrderActivity & { readonly id: string };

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

/** Facilities whose next use is the module's own, by uuid. */
const passes = new Set<string>();

function realActivity(facility: FacilityItem, id: string): Usable | undefined {
  const { activities } = facility.system as {
    activities?: { get(id: string): Partial<Usable> | undefined };
  };
  const found = activities?.get(id);
  return typeof found?.use === "function" ? (found as Usable) : undefined;
}

/** Issues the order without dnd5e's dialog, letting it past the picker. */
export async function issueChosen(
  activity: RecruitActivity,
  facility: FacilityItem,
  choice: RecruitChoice,
  costs: { readonly days: number; readonly gold: number },
): Promise<void> {
  const real = realActivity(facility, activity.id);
  if (!real) return;
  await facility.setFlag(MODULE_ID, FLAG.recruit, choice);
  passes.add(facility.uuid);
  try {
    await real.use({ costs: { ...costs } }, { configure: false }, {});
  } finally {
    // Another hook may have refused it before the picker saw it.
    passes.delete(facility.uuid);
  }
}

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

/** Stops a Menagerie's recruit order to pick its creature first. */
export function installRecruitPicker(hooks: HookBus, deps: PickDeps): void {
  hooks.on("dnd5e.preUseActivity", (activity: RecruitActivity) => {
    const facility = facilityOf(activity);
    if (!facility || activity.order !== "recruit") return undefined;
    if (passes.has(facility.uuid)) return undefined;
    if (facility.system.type.subtype !== MENAGERIE) return undefined;
    pickCreature(activity, facility, deps).catch(deps.onError);
    return false;
  });
}
