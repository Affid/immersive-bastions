import { MODULE_ID } from "../constants.ts";
import { summarize, type BastionState } from "../domain/next-steps.ts";
import { alertsHtml, alertsOf, visitAlerts } from "./bastion-alerts.ts";
import { findBastionActor } from "./bastion-actor.ts";
import {
  choicesPanelHtml,
  wireChoicesPanel,
  type ChoicePanelDeps,
} from "./bastion-choices.ts";
import { historyOf, lastTurnHtml } from "./bastion-history.ts";
import type { TabPart } from "./bastion-window.ts";
import {
  depositPanelHtml,
  depositState,
  wireDeposit,
} from "./deposit-panel.ts";
import { readForecast } from "./forecast-read.ts";
import { researchPanelHtml } from "./research-list.ts";
import { trainingPanelHtml, wireTrainButtons } from "./training-list.ts";
import { meditationLineHtml } from "./benefit-overview.ts";
import { studyLineHtml } from "./museum-view.ts";
import { restPanelHtml, wireRestButtons } from "./rest-overview.ts";
import { escapeHtml } from "./html.ts";
import { wireOrderButtons } from "./order-actions.ts";
import { orderButtonsHtml } from "./order-card-view.ts";
import { orderStates } from "./order-open.ts";
import { roomVisits } from "./room-visits.ts";
import { stepsHtml, wireSteps } from "./bastion-steps.ts";
import { panelState, turnPanelHtml, wirePanel } from "./turn-panel.ts";
import type { ActorDocument } from "./types.ts";

/** The bastion's state, read in the entry (docs/PLAN.md 13, item 185). */
export interface SummaryDeps {
  readonly bastionState?: (
    character: ActorDocument,
  ) => BastionState | undefined;
}

/**
 * The Bastion window's Overview tab (docs/PLAN.md 8.9): next steps,
 * this bastion turn and where the owner is, the last bastion turn in a
 * line (its History button a tab link), the purse with Deposit, then
 * events to answer, research, benefits and what needs attention.
 */
export const overviewPart: TabPart<ChoicePanelDeps & SummaryDeps> = {
  tab: "overview",
  html: (character, deps, l) => {
    const bastion = findBastionActor(character, deps.port);
    if (!bastion)
      return `<p class="ib-muted">${escapeHtml(l(`${MODULE_ID}.bastion.notReady`))}</p>`;
    const state = deps.bastionState?.(character);
    const orders = orderStates(character, bastion, deps);
    const buttons = (id: string, name: string): string => {
      const order = orders.get(id);
      return order?.badge === "open"
        ? orderButtonsHtml({ id, name }, order, l)
        : "";
    };
    return [
      state ? stepsHtml(summarize(state), l, buttons) : "",
      turnPanelHtml(panelState(character, bastion, deps), l),
      lastTurnHtml(historyOf(character, deps) ?? { rows: [] }, l),
      depositPanelHtml(depositState(character, bastion, deps), l),
      choicesPanelHtml(character, bastion, deps, l),
      researchPanelHtml(character, bastion, deps, l),
      trainingPanelHtml(character, bastion, deps, l),
      meditationLineHtml(character, bastion, l),
      studyLineHtml(character, bastion, l),
      restPanelHtml(character, bastion, deps, l),
      alertsHtml(
        [
          ...alertsOf(readForecast(character, deps)),
          ...visitAlerts(roomVisits(character, bastion)),
        ],
        l,
      ),
    ].join("");
  },
  wire: (panel, app, character, deps) => {
    wireSteps(panel, app, character, deps);
    wireOrderButtons(panel, app, character, deps);
    wirePanel(panel, app, character, deps);
    wireDeposit(panel, app, character, deps);
    wireChoicesPanel(panel, character, deps);
    deps.wireResearch?.(panel);
    wireTrainButtons(panel, deps);
    wireRestButtons(panel, deps);
  },
};
