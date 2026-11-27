import { MODULE_ID } from "../constants.ts";
import type { RecruitChoice } from "../domain/recruit.ts";
import { FLAG } from "./flags.ts";
import type { OrderActivity } from "./orders.ts";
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
  /** A dialog with buttons and a count field: the button and the count. */
  readonly ask?: (
    title: string,
    content: string,
    buttons: readonly AskButton[],
  ) => Promise<AskAnswer | null>;
}

export interface AskButton {
  readonly action: string;
  readonly label: string;
}

export interface AskAnswer {
  readonly action: string;
  readonly count: number;
}

interface Usable {
  use(usage: object, dialog: object, message: object): Promise<unknown>;
}

export type RecruitActivity = OrderActivity & { readonly id: string };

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

/** Whether this facility's use is the module's own, already chosen. */
export function hasPass(facility: FacilityItem): boolean {
  return passes.has(facility.uuid);
}
