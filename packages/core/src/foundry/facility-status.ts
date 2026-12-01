import { MODULE_ID } from "../constants.ts";
import type { StepFacility } from "../domain/next-steps.ts";
import type { RoomStatus } from "../domain/room-state.ts";
import { escapeHtml } from "./html.ts";

/**
 * A facility's state as a badge, an icon and a word, never colour alone
 * (docs/PLAN-UX.md 3.1, 3.4): on the sheet's rows and the Bastion
 * window's facility cards.
 */

type Localize = (key: string) => string;

export type BadgeStatus = RoomStatus | "held";

const ICON: Readonly<Record<BadgeStatus, string>> = {
  working: "fa-hammer",
  idle: "fa-pause",
  awaiting: "fa-coins",
  locked: "fa-lock",
  disabled: "fa-screwdriver-wrench",
  unbuilt: "fa-trowel-bricks",
  held: "fa-hourglass-half",
};

/** A room waiting for the GM rather than for money reads as held. */
export function badgeStatus(
  facility: Pick<StepFacility, "status" | "held">,
): BadgeStatus {
  return facility.status === "awaiting" && facility.held
    ? "held"
    : facility.status;
}

export function statusBadgeHtml(status: BadgeStatus, l: Localize): string {
  return `<span class="ib-badge ib-st-${status}"><i class="fa-solid ${ICON[status]}" inert></i> ${escapeHtml(l(`${MODULE_ID}.sheet.status.${status}`))}</span>`;
}
