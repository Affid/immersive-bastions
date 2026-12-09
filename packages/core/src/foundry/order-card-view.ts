import { MODULE_ID } from "../constants.ts";
import { escapeHtml } from "./html.ts";
import type { OrderCardState } from "./order-open.ts";

/**
 * An order's lock on its facility's card (docs/PLAN-PLAY-FIXES.md 6):
 * Open or Locked, the owner's line, then Change order and Cancel order.
 * The next steps show the buttons alone.
 */
type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

interface Room {
  readonly id: string;
  readonly name: string;
}

const T = `${MODULE_ID}.orderChange`;

export function orderButtonsHtml(
  room: Room,
  state: Pick<OrderCardState, "cancel" | "change">,
  l: Localize,
): string {
  const button = (key: "change" | "cancel"): string => {
    const label = l(`${T}.${key}In`, { room: room.name });
    return `<button type="button" class="ib-btn" data-ib-order-${key}="${escapeHtml(room.id)}" aria-label="${escapeHtml(label)}">${escapeHtml(l(`${T}.${key}`))}</button>`;
  };
  const buttons = [
    ...(state.change ? [button("change")] : []),
    ...(state.cancel ? [button("cancel")] : []),
  ];
  return buttons.length > 0
    ? `<span class="ib-row">${buttons.join("")}</span>`
    : "";
}

export function orderCardHtml(
  room: Room,
  state: OrderCardState | undefined,
  l: Localize,
): string {
  if (!state) return "";
  const { badge, note } = state;
  const badgeHtml = badge
    ? `<span class="ib-badge ib-st-${badge === "open" ? "awaiting" : "idle"}"><i class="fa-solid fa-lock${badge === "open" ? "-open" : ""}" inert></i> ${escapeHtml(l(`${T}.badge.${badge}`))}</span>`
    : "";
  const noteHtml = note
    ? `<span class="ib-muted">${escapeHtml(l(`${T}.line.${note}`))}</span>`
    : "";
  const head =
    badgeHtml || noteHtml
      ? `<div class="ib-row">${badgeHtml}${noteHtml}</div>`
      : "";
  return `${head}${orderButtonsHtml(room, state, l)}`;
}
