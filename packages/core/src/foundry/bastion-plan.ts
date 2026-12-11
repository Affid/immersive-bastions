import { MODULE_ID } from "../constants.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { notReadyHtml } from "./bastion-not-ready.ts";
import type { RoomsDeps } from "./bastion-rooms.ts";
import type { TabPart } from "./bastion-window.ts";
import { escapeHtml } from "./html.ts";
import { planPanelHtml, planState, wirePlan } from "./plan-panel.ts";

/**
 * The Bastion window's Plan tab (docs/PLAN.md 8.9): the week plan,
 * which used to sit under the facilities. Never empty: without a
 * bastion, or a facility with orders, it says so (docs/PLAN.md 13, item 354).
 */
export const planPart: TabPart<RoomsDeps> = {
  tab: "plan",
  html: (character, deps, l) => {
    if (!findBastionActor(character, deps.port))
      return notReadyHtml(character, l);
    return (
      planPanelHtml(planState(character, deps), l) ||
      `<p class="ib-muted">${escapeHtml(l(`${MODULE_ID}.plan.noOrders`))}</p>`
    );
  },
  wire: (panel, app, character, deps) => {
    const plan = panel.querySelector(`.${MODULE_ID}-plan`);
    if (plan) wirePlan(plan, app, character, deps);
  },
};
