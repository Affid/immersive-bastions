import { MODULE_ID } from "../constants.ts";
import type { RecruitChoice } from "../domain/recruit.ts";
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
  type AskAnswer,
  type AskButton,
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

interface TroopState {
  readonly lieutenants: number;
  readonly hasArmy: boolean;
}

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
): RecruitChoice | TroopRefusal | undefined {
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

export async function pickTroops(
  activity: RecruitActivity,
  facility: FacilityItem,
  deps: PickDeps,
): Promise<void> {
  const { port } = deps;
  const state: TroopState = {
    lieutenants: facility.system.hirelings?.value.length ?? 0,
    hasArmy: armyOf(facility, port) !== undefined,
  };
  const offered = buttons(state, port);
  if (offered.length === 0 || !deps.ask) {
    refuse(port, "nothing", facility);
    return;
  }
  const title = port.localize(`${T}.ask.title`);
  const answer = await deps.ask(title, content(state, port), offered);
  const choice = answer ? choiceFrom(answer, state) : undefined;
  if (choice === undefined) return;
  if (typeof choice === "string") {
    refuse(port, choice, facility);
    return;
  }
  await issueChosen(
    activity,
    facility,
    choice,
    { days: port.turnDays(), gold: 0 },
    port,
  );
}
