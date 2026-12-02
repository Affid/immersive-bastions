import { MODULE_ID } from "../constants.ts";
import {
  readHistory,
  type HistoryRow,
  type TurnHistory,
} from "../domain/turn-history.ts";
import { TURN_LOG_FLAG } from "../domain/turn-log-read.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { TabPart } from "./bastion-window.ts";
import { readEventChoices } from "./event-choices-read.ts";
import { flag } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The Bastion window's History tab (docs/PLAN-HISTORY.md 3): the turn
 * log, newest bastion turn first, a card per turn. It only reads; its
 * one button opens the Ledger tab.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

/** A world time as a date in dnd5e's calendar; empty when it can't. */
export type FormatDate = (at: number) => string;

export interface HistoryDeps {
  readonly formatDate?: FormatDate;
}

const T = `${MODULE_ID}.bastion.history`;

const icon = (name: string): string => `<i class="fa-solid ${name}" inert></i>`;

const text = (l: Localize, key: string, data?: Record<string, string>) =>
  escapeHtml(l(`${T}.${key}`, data));

function badgesHtml(row: HistoryRow, l: Localize): string {
  const state = row.mode === "orders" ? "ib-st-working" : "ib-st-idle";
  const chip = (inner: string): string =>
    `<span class="ib-chip">${inner}</span>`;
  return [
    `<div class="ib-row"><span class="ib-badge ${state}">${text(l, `mode.${row.mode}`)}</span>`,
    chip(
      row.days > 0
        ? text(l, "days", { days: String(row.days) })
        : text(l, "calendar"),
    ),
    row.gold.in > 0
      ? chip(text(l, "gained", { gold: String(row.gold.in) }))
      : "",
    row.gold.out > 0
      ? chip(text(l, "spent", { gold: String(row.gold.out) }))
      : "",
    "</div>",
  ].join("");
}

function eventHtml(row: HistoryRow, l: Localize): string {
  const shield = icon("fa-shield-halved");
  if (!row.event) {
    if (!row.held) return "";
    const key = row.held === "waits" ? "eventWaits" : "eventDecided";
    return `<p class="ib-row">${shield}<span>${text(l, key)}</span></p>`;
  }
  const name = escapeHtml(l(`${MODULE_ID}.events.names.${row.event}`));
  const waits = row.held === "waits";
  const badge = waits
    ? `<span class="ib-badge ib-st-held">${icon("fa-clock")} ${text(l, "waits")}</span>`
    : "";
  const hint = waits ? `<p class="ib-muted">${text(l, "waitsHint")}</p>` : "";
  return `<p class="ib-row">${shield}<span>${text(l, "event")} <strong>${name}</strong></span>${badge}</p>${hint}`;
}

const section = (label: string, items: readonly string[]): string =>
  items.length === 0
    ? ""
    : `<div><h4 class="ib-label">${label}</h4><ul class="ib-list">${items.join("")}</ul></div>`;

function doneHtml(row: HistoryRow, l: Localize): string {
  const completed = row.completed.map(
    (c) =>
      `<li>${icon("fa-hammer")} <strong>${escapeHtml(c.name)}:</strong> ${escapeHtml(l(`DND5E.FACILITY.Orders.${c.order}.inf`))}</li>`,
  );
  const delivered = row.delivered.map(
    (d) =>
      `<li>${icon("fa-box")} ${text(l, "line", { count: String(d.quantity), name: d.name })}</li>`,
  );
  const calendar = row.days === 0;
  const nothing = completed.length + delivered.length === 0 && !calendar;
  return [
    section(text(l, "completed"), completed),
    section(text(l, "delivered"), delivered),
    nothing ? `<p class="ib-muted">${text(l, "nothing")}</p>` : "",
    calendar ? `<p class="ib-muted">${text(l, "calendarNote")}</p>` : "",
  ].join("");
}

function undoHtml(row: HistoryRow, l: Localize): string {
  if (!row.undo) return "";
  const line =
    row.undo === "can"
      ? text(l, "undo")
      : text(l, "noUndo", {
          reason: l(`${MODULE_ID}.revert.noUndo.${row.undo}`),
        });
  return `<p class="ib-note">${icon("fa-rotate-left")}<span>${line}</span></p>`;
}

function rowHtml(row: HistoryRow, l: Localize, date: FormatDate): string {
  const when = date(row.at);
  const dated = when
    ? `<small class="ib-end ib-muted">${escapeHtml(when)}</small>`
    : "";
  return [
    `<li class="ib-card"><h3 class="ib-card-title">${text(l, "turn", { turn: String(row.turn) })}${dated}</h3>`,
    badgesHtml(row, l),
    eventHtml(row, l),
    doneHtml(row, l),
    undoHtml(row, l),
    "</li>",
  ].join("");
}

export function historyHtml(
  history: TurnHistory,
  l: Localize,
  date: FormatDate,
): string {
  if (history.rows.length === 0)
    return `<p class="ib-muted">${text(l, "none")}</p>`;
  const ledger = escapeHtml(l(`${MODULE_ID}.bastion.tabs.ledger`));
  return [
    `<p class="ib-note">${icon("fa-circle-info")}<span class="ib-grow">${text(l, "ledger")}</span>`,
    `<button type="button" class="ib-btn" data-ib-show-tab="ledger">${ledger}</button></p>`,
    `<ol class="ib-turns" aria-label="${text(l, "list")}">`,
    ...history.rows.map((row) => rowHtml(row, l, date)),
    "</ol>",
    history.before === undefined
      ? ""
      : `<p class="ib-muted">${text(l, "before", { turn: String(history.before) })}</p>`,
  ].join("");
}

/** The bastion's log as this user sees it; undefined without a bastion. */
export function historyOf(
  character: ActorDocument,
  deps: Pick<TurnDeps, "port" | "isGM">,
): TurnHistory | undefined {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return undefined;
  const held = Object.values(readEventChoices(bastion)).filter(
    (c) => c.kind === "held",
  );
  return readHistory(flag(bastion, TURN_LOG_FLAG), held, {
    isGM: deps.isGM(),
  });
}

function lastEvent(row: HistoryRow, l: Localize): string {
  if (row.event) return l(`${MODULE_ID}.events.names.${row.event}`);
  if (row.held === "waits") return l(`${T}.lastWaits`);
  return row.held === "decided" ? l(`${T}.lastDecided`) : "";
}

/**
 * The Overview's line on the newest turn (docs/PLAN-HISTORY.md 3.9),
 * with a button that opens the History tab; nothing before the first.
 */
export function lastTurnHtml(history: TurnHistory, l: Localize): string {
  const row = history.rows[0];
  if (!row) return "";
  const items = row.delivered.reduce((sum, d) => sum + d.quantity, 0);
  const count = (key: string, n: number): string =>
    n > 0 ? l(`${T}.${key}`, { count: String(n) }) : "";
  const parts = [
    l(`${T}.lastMode.${row.mode}`),
    count("lastCompleted", row.completed.length),
    count("lastDelivered", items),
    lastEvent(row, l),
  ].filter((part) => part !== "");
  const line = l(`${T}.last`, {
    turn: String(row.turn),
    summary: parts.join(", "),
  });
  const tab = escapeHtml(l(`${MODULE_ID}.bastion.tabs.history`));
  return `<p class="ib-note">${icon("fa-clock-rotate-left")}<span class="ib-grow">${escapeHtml(line)}</span><button type="button" class="ib-btn" data-ib-show-tab="history">${tab}</button></p>`;
}

export const historyPart: TabPart<TurnDeps & HistoryDeps> = {
  tab: "history",
  html: (character, deps, l) => {
    const history = historyOf(character, deps);
    if (!history)
      return `<p class="ib-muted">${escapeHtml(l(`${MODULE_ID}.bastion.notReady`))}</p>`;
    return historyHtml(history, l, deps.formatDate ?? (() => ""));
  },
  // Its one button, the Ledger's, is a tab link the window wires.
  wire: () => undefined,
};
