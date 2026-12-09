import { MODULE_ID } from "../constants.ts";
import type { RecruitChoice } from "../domain/recruit.ts";
import { NOTHING_AHEAD, type RecruitsAhead } from "../domain/recruit-ahead.ts";
import { FLAG } from "./flags.ts";
import type { OrderActivity } from "./orders.ts";
import type { FoundryPort } from "./port.ts";
import type { OutcomeAsk } from "./research-ask.ts";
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
  /** The `outcome-ask` chunk, whose list the Construct Forge asks. */
  readonly outcomeAsk?: () => Promise<OutcomeAsk>;
}

/** The dialogs a recruit is chosen in, to issue it or to queue it. */
export type RecruitDialogs = Pick<
  PickDeps,
  "browseActor" | "confirm" | "ask" | "outcomeAsk"
>;

export type ChooseDeps = RecruitDialogs & { readonly port: FoundryPort };

/** How a recruit is chosen: after what is ahead of it, and whether queued. */
export interface ChooseHow {
  readonly ahead: RecruitsAhead;
  readonly queue: boolean;
}

/** Issuing now: nothing is ahead, as dnd5e issues one order at a time. */
export const TO_ISSUE: ChooseHow = Object.freeze({
  ahead: NOTHING_AHEAD,
  queue: false,
});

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

/** The days and gold an order chosen first is issued with. */
export interface IssueCosts {
  readonly days: number;
  readonly gold: number;
}

/**
 * Issues the order without dnd5e's dialog, letting it past the picker
 * once. When another hook refuses it, the choice is cleared again.
 */
export async function issueChosen(
  activity: RecruitActivity,
  facility: FacilityItem,
  choice: RecruitChoice,
  costs: IssueCosts,
  port: FoundryPort,
): Promise<void> {
  await issueNoted(activity, facility, FLAG.recruit, choice, costs, port);
}

/**
 * Saves what the owner chose under `key` on the facility, then issues the
 * order without dnd5e's dialog, past the module's pickers once; when
 * another hook refuses it, the choice is cleared again. True once issued.
 */
export async function issueNoted(
  activity: RecruitActivity,
  facility: FacilityItem,
  key: string,
  choice: object,
  costs: IssueCosts,
  port: FoundryPort,
): Promise<boolean> {
  const real = realActivity(facility, activity.id);
  if (!real) {
    port.notify(
      "warn",
      port.localize(`${MODULE_ID}.recruit.noOrder`, {
        facility: facility.name,
      }),
    );
    return false;
  }
  const used = await useWithChoice(facility, key, choice, () =>
    real.use({ costs: { ...costs } }, { configure: false }, {}),
  );
  return Boolean(used);
}

/**
 * Saves the choice under `key` on the facility and runs `use` past the
 * pickers once. The choice is cleared again when the use is refused or
 * fails; a failure goes on to the caller.
 */
export async function useWithChoice(
  facility: FacilityItem,
  key: string,
  choice: object,
  use: () => Promise<unknown>,
): Promise<unknown> {
  await facility.setFlag(MODULE_ID, key, choice);
  let used: unknown = undefined;
  passes.add(facility.uuid);
  try {
    used = await use();
  } finally {
    // Another hook may have refused it before the picker saw it.
    passes.delete(facility.uuid);
    if (!used) await facility.unsetFlag(MODULE_ID, key);
  }
  return used;
}

/** Takes the facility's one-time pass, if it has one. */
export function takePass(facility: FacilityItem): boolean {
  return passes.delete(facility.uuid);
}
