import { MODULE_ID } from "../constants.ts";
import { alertsHtml, alertsOf, visitAlerts } from "./bastion-alerts.ts";
import { findBastionActor } from "./bastion-actor.ts";
import {
  choicesPanelHtml,
  wireChoicesPanel,
  type ChoicePanelDeps,
} from "./bastion-choices.ts";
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
import { restPanelHtml, wireRestButtons } from "./rest-overview.ts";
import { escapeHtml } from "./html.ts";
import { roomVisits } from "./room-visits.ts";
import { panelState, turnPanelHtml, wirePanel } from "./turn-panel.ts";

/**
 * The Bastion window's Overview tab (docs/PLAN.md 8.9): the
 * turn panel, the purse with Deposit, and what needs attention. The first
 * two used to sit on dnd5e's Bastion tab.
 */
export const overviewPart: TabPart<ChoicePanelDeps> = {
  tab: "overview",
  html: (character, deps, l) => {
    const bastion = findBastionActor(character, deps.port);
    if (!bastion)
      return `<p class="ib-muted">${escapeHtml(l(`${MODULE_ID}.bastion.notReady`))}</p>`;
    return [
      turnPanelHtml(panelState(character, bastion, deps), l),
      depositPanelHtml(depositState(character, bastion, deps), l),
      choicesPanelHtml(character, bastion, deps, l),
      researchPanelHtml(character, bastion, deps, l),
      trainingPanelHtml(character, bastion, deps, l),
      meditationLineHtml(character, bastion, l),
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
    wirePanel(panel, app, character, deps);
    wireDeposit(panel, app, character, deps);
    wireChoicesPanel(panel, character, deps);
    deps.wireResearch?.(panel);
    wireTrainButtons(panel, deps);
    wireRestButtons(panel, deps);
  },
};
