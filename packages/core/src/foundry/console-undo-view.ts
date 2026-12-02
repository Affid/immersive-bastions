import { MODULE_ID } from "../constants.ts";
import type { LineIcon } from "../domain/turn-lines.ts";
import { escapeHtml } from "./html.ts";
import type { PreviewLine, UndoPreview } from "./turn-undo-run.ts";

/**
 * The Turn Console's preview of undoing the last bastion turn
 * (docs/PLAN-REVERT.md 3.8): a card inside the window with a block per
 * character, a tick each, what will be undone and what blocks it, then
 * Cancel and Undo. Built in code with the console's own classes.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface UndoView {
  readonly previews: readonly UndoPreview[];
  /** Characters the GM unticked. */
  readonly unticked: ReadonlySet<string>;
}

const T = `${MODULE_ID}.console.undo`;

const icon = (name: string): string => `<i class="fa-solid ${name}" inert></i>`;

const ICONS: Readonly<Record<LineIcon, string>> = {
  facility: "fa-hammer",
  storage: "fa-box-open",
  coins: "fa-coins",
  staff: "fa-user",
  event: "fa-shield-halved",
  turn: "fa-rotate-left",
  record: "fa-scroll",
};

function listHtml(
  label: string,
  lines: readonly PreviewLine[],
  warn = false,
): string {
  if (lines.length === 0) return "";
  const items = lines.map(
    (l) =>
      `<li class="ib-note">${icon(warn ? "fa-triangle-exclamation" : ICONS[l.icon])}<span>${escapeHtml(l.text)}</span></li>`,
  );
  return `<h4 class="ib-label">${escapeHtml(label)}</h4><ul class="ib-list">${items.join("")}</ul>`;
}

/** Whether a character's turn will be undone as the window stands. */
export function ticked(p: UndoPreview, view: UndoView): boolean {
  return p.state === "ready" && !view.unticked.has(p.uuid);
}

function badgesHtml(p: UndoPreview, l: Localize): string {
  const turn = `<span class="ib-badge">${escapeHtml(l(`${T}.turn`, { turn: String(p.turn) }))}</span>`;
  const days = `<span class="ib-badge ib-muted">${escapeHtml(l(`${T}.days`, { days: String(p.days) }))}</span>`;
  const cant =
    p.state === "ready"
      ? ""
      : `<span class="ib-badge ib-st-check">${icon("fa-triangle-exclamation")} ${escapeHtml(l(`${T}.state.${p.state}`))}</span>`;
  return `<span class="ib-row ib-end">${turn}${days}${cant}</span>`;
}

function headHtml(p: UndoPreview, view: UndoView, l: Localize): string {
  const on = ticked(p, view) ? " checked" : "";
  const off = p.state === "ready" ? "" : " disabled";
  const img = p.img
    ? `<img class="ib-avatar" src="${escapeHtml(p.img)}" alt="">`
    : "";
  const sub = p.bastionName
    ? `<span class="ib-muted">${escapeHtml(p.bastionName)}</span>`
    : "";
  return [
    `<label class="ib-phead">`,
    `<input type="checkbox" data-ib-undo-tick="${escapeHtml(p.uuid)}" data-ib-undo-turn="${String(p.turn)}" data-ib-undo-name="${escapeHtml(p.name)}"${on}${off}>`,
    img,
    `<span class="ib-head-main"><strong>${escapeHtml(p.name)}</strong>${sub}</span>`,
    badgesHtml(p, l),
    `</label>`,
  ].join("");
}

function noteFor(p: UndoPreview, l: Localize): string {
  const text =
    p.state === "blocked"
      ? l(`${T}.blockedNote`, { name: p.name })
      : p.state === "busy"
        ? l(`${T}.busyNote`)
        : p.state === "missing"
          ? (p.reason ?? l(`${T}.missingNote`))
          : "";
  return text ? `<p class="hint">${escapeHtml(text)}</p>` : "";
}

function characterHtml(p: UndoPreview, view: UndoView, l: Localize): string {
  return [
    `<div class="ib-prow">`,
    headHtml(p, view, l),
    `<div class="ib-pbody">`,
    listHtml(l(`${T}.will`), p.state === "missing" ? [] : p.lines),
    listHtml(l(`${T}.blocked`), p.blockers, true),
    noteFor(p, l),
    `</div></div>`,
  ].join("");
}

/** The Undo button's words for so many ticked characters. */
export function undoLabel(count: number, l: Localize): string {
  return l(`${T}.go`, { count: String(count) });
}

export function undoHtml(view: UndoView, l: Localize): string {
  const count = view.previews.filter((p) => ticked(p, view)).length;
  const body =
    view.previews.length === 0
      ? `<p>${escapeHtml(l(`${T}.none`))}</p>`
      : view.previews.map((p) => characterHtml(p, view, l)).join("");
  return [
    `<section class="ib-card" aria-labelledby="ib-undo-title" data-ib-undo-card>`,
    `<h3 id="ib-undo-title" class="ib-card-title">${icon("fa-rotate-left")} ${escapeHtml(l(`${T}.title`))}</h3>`,
    `<p>${escapeHtml(l(`${T}.intro`))}</p>`,
    body,
    `<p class="ib-note">${icon("fa-circle-info")}<span>${escapeHtml(l(`${T}.never`))}</span></p>`,
    `<div class="ib-row"><span class="ib-row ib-end">`,
    `<button type="button" class="ib-btn" data-ib-undo="cancel">${escapeHtml(l(`${T}.cancel`))}</button>`,
    `<button type="button" class="ib-btn ib-primary" data-ib-undo="go"${count === 0 ? " disabled" : ""}>${icon("fa-rotate-left")} <span data-ib-undo-label>${escapeHtml(undoLabel(count, l))}</span></button>`,
    `</span></div>`,
    `</section>`,
  ].join("");
}
