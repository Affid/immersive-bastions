import { MODULE_ID } from "../constants.ts";
import { escapeHtml } from "./html.ts";
import type { OrderLine } from "./order-open.ts";

/**
 * A character's orders on the Turn Console (docs/PLAN-PLAY-FIXES.md 6):
 * "N open" among the row's badges; in the row, each running order with
 * its state and Cancel, then Lock orders and Unlock for this character.
 */
export interface RowOrders {
  readonly lines: readonly OrderLine[];
  /** The setting: owners may change orders until a GM locks them. */
  readonly changeOrders: boolean;
  /** Open orders, and an open Maintain, that Lock orders locks. */
  readonly open: number;
  /** Locked records, which Unlock opens again. */
  readonly locked: number;
}

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const O = `${MODULE_ID}.orderChange`;
const T = `${O}.console`;

const icon = (name: string): string => `<i class="fa-solid ${name}" inert></i>`;

export function ordersBadgeHtml(
  orders: RowOrders | undefined,
  l: Localize,
): string {
  if (!orders?.changeOrders || orders.open === 0) return "";
  const text = l(`${T}.open`, { count: String(orders.open) });
  return `<span class="ib-badge ib-st-awaiting">${icon("fa-lock-open")} ${escapeHtml(text)}</span>`;
}

function rowHtml(
  uuid: string,
  line: OrderLine,
  changeOrders: boolean,
  l: Localize,
): string {
  const order = l(`DND5E.FACILITY.Orders.${line.order}.inf`);
  const what = line.item ? `${order}: ${line.item}` : order;
  const state = changeOrders
    ? l(`${O}.badge.${line.open ? "open" : "locked"}`)
    : "";
  const label = l(`${O}.cancelIn`, { room: line.room });
  const cancel = `<button type="button" class="ib-btn" data-ib-order-cancel="${escapeHtml(line.facilityId)}" data-ib-order-uuid="${escapeHtml(uuid)}" aria-label="${escapeHtml(label)}">${escapeHtml(l(`${O}.cancel`))}</button>`;
  const cells = [
    line.room,
    what,
    `${String(line.done)} / ${String(line.max)}`,
    state,
  ].map((text) => `<td>${escapeHtml(text)}</td>`);
  return `<tr>${cells.join("")}<td>${cancel}</td></tr>`;
}

function tableHtml(uuid: string, orders: RowOrders, l: Localize): string {
  if (orders.lines.length === 0) return "";
  const heads = ["facility", "order", "days", "state"]
    .map((key) => `<th scope="col">${escapeHtml(l(`${T}.${key}`))}</th>`)
    .join("");
  const rows = orders.lines
    .map((line) => rowHtml(uuid, line, orders.changeOrders, l))
    .join("");
  return `<table class="ib-table"><thead><tr>${heads}<th></th></tr></thead><tbody>${rows}</tbody></table>`;
}

function lockHtml(
  uuid: string,
  name: string,
  orders: RowOrders,
  l: Localize,
): string {
  if (!orders.changeOrders) return "";
  const button = (how: "lock" | "unlock", fa: string, hint: string) =>
    `<p class="ib-row"><button type="button" class="ib-btn" data-ib-orders-${how}="${escapeHtml(uuid)}">${icon(fa)} ${escapeHtml(l(`${T}.${how}For`, { name }))}</button><span class="ib-muted">${escapeHtml(l(`${T}.${hint}`, { name }))}</span></p>`;
  return [
    ...(orders.open > 0 ? [button("lock", "fa-lock", "lockHint")] : []),
    ...(orders.locked > 0
      ? [button("unlock", "fa-lock-open", "unlockHint")]
      : []),
  ].join("");
}

export function ordersHtml(
  uuid: string,
  name: string,
  orders: RowOrders | undefined,
  l: Localize,
): string {
  if (!orders) return "";
  const body = `${tableHtml(uuid, orders, l)}${lockHtml(uuid, name, orders, l)}`;
  if (!body) return "";
  return `<h4 class="ib-label">${escapeHtml(l(`${T}.title`))}</h4>${body}`;
}
