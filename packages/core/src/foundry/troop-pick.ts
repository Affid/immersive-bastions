import { MODULE_ID } from "../constants.ts";
import type { RecruitChoice } from "../domain/recruit.ts";
import { troopsAfter, type TroopState } from "../domain/recruit-ahead.ts";
import {
  checkLieutenant,
  checkSoldiers,
  MAX_LIEUTENANTS,
  soldierCap,
  type TroopRefusal,
} from "../domain/war-room.ts";
import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import {
  issueChosen,
  TO_ISSUE,
  type AskAnswer,
  type AskButton,
  type ChooseDeps,
  type ChooseHow,
  type PickDeps,
  type RecruitActivity,
} from "./recruit-issue.ts";
import { armyOf } from "./troops.ts";
import type { FacilityItem } from "./types.ts";

/**
 * The War Room's recruit dialog: a lieutenant (free, up to ten) or
 * soldiers, on foot or mounted, up to what the lieutenants muster. Only
 * what can be recruited now is offered; the answer is checked again.
 */

const T = `${MODULE_ID}.warRoom`;
const QUEUE = `${MODULE_ID}.plan.recruit`;

type TroopChoice = Extract<
  RecruitChoice,
  { readonly kind: "lieutenant" | "soldiers" }
>;

function buttons(state: TroopState, port: FoundryPort): readonly AskButton[] {
  const label = (action: string): AskButton => ({
    action,
    label: port.localize(`${T}.ask.${action}`),
  });
  const soldiers = !state.hasArmy && state.lieutenants > 0;
  return [
    ...(state.lieutenants < MAX_LIEUTENANTS ? [label("lieutenant")] : []),
    ...(soldiers ? [label("soldiers"), label("mounted")] : []),
  ];
}

function content(state: TroopState, port: FoundryPort): string {
  const foot = soldierCap(state.lieutenants, false);
  const text = port.localize(`${T}.ask.text`, {
    lieutenants: String(state.lieutenants),
    foot: String(foot),
    mounted: String(soldierCap(state.lieutenants, true)),
  });
  const count =
    !state.hasArmy && foot > 0
      ? `<label>${escapeHtml(port.localize(`${T}.ask.count`))} <input type="number" name="count" min="1" max="${String(foot)}" value="${String(foot)}"></label>`
      : "";
  return `<p>${escapeHtml(text)}</p>${count}`;
}

/** The recruit the answer asks for, or why it can't be had. */
function choiceFrom(
  answer: AskAnswer,
  state: TroopState,
): TroopChoice | TroopRefusal | undefined {
  if (answer.action === "lieutenant")
    return checkLieutenant(state.lieutenants) ?? { kind: "lieutenant" };
  if (answer.action !== "soldiers" && answer.action !== "mounted")
    return undefined;
  const soldiers = {
    count: answer.count,
    mounted: answer.action === "mounted",
  };
  return (
    checkSoldiers({ ...state, ...soldiers }) ?? {
      kind: "soldiers",
      ...soldiers,
    }
  );
}

function refuse(port: FoundryPort, key: string, facility: FacilityItem): void {
  port.notify(
    "warn",
    port.localize(`${T}.refusal.${key}`, { facility: facility.name }),
  );
}

/**
 * A lieutenant or soldiers that can be had once those ahead have come,
 * asked in the troop dialog; null when closed or refused.
 */
export async function chooseTroops(
  facility: FacilityItem,
  deps: ChooseDeps,
  how: ChooseHow = TO_ISSUE,
): Promise<TroopChoice | null> {
  const { port } = deps;
  const now: TroopState = {
    lieutenants: facility.system.hirelings?.value.length ?? 0,
    hasArmy: armyOf(facility, port) !== undefined,
  };
  const state = troopsAfter(now, how.ahead);
  const offered = buttons(state, port);
  if (offered.length === 0 || !deps.ask) {
    refuse(port, "nothing", facility);
    return null;
  }
  const title = how.queue ? `${QUEUE}.troopTitle` : `${T}.ask.title`;
  const answer = await deps.ask(
    port.localize(title),
    content(state, port),
    offered,
  );
  const choice = answer ? choiceFrom(answer, state) : undefined;
  if (choice === undefined) return null;
  if (typeof choice === "string") {
    refuse(port, choice, facility);
    return null;
  }
  return choice;
}

export async function pickTroops(
  activity: RecruitActivity,
  facility: FacilityItem,
  deps: PickDeps,
): Promise<void> {
  const choice = await chooseTroops(facility, deps);
  if (!choice) return;
  const costs = { days: deps.port.turnDays(), gold: 0 };
  await issueChosen(activity, facility, choice, costs, deps.port);
}
