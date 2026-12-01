import { MODULE_ID } from "../constants.ts";
import type { RoomsDeps } from "./bastion-rooms.ts";
import type { TabPart } from "./bastion-window.ts";
import { planPanelHtml, planState, wirePlan } from "./plan-panel.ts";

/**
 * The Bastion window's Plan tab (docs/PLAN-UX.md 3.4): the week plan,
 * which used to sit under the facilities.
 */
export const planPart: TabPart<RoomsDeps> = {
  tab: "plan",
  html: (character, deps, l) => planPanelHtml(planState(character, deps), l),
  wire: (panel, app, character, deps) => {
    const plan = panel.querySelector(`.${MODULE_ID}-plan`);
    if (plan) wirePlan(plan, app, character, deps);
  },
};
