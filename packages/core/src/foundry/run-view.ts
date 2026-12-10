import { MODULE_ID } from "../constants.ts";
import {
  AVAILABILITIES,
  MAX_WEEKS,
  readWeeks,
  type Availability,
  type OwnerPreview,
} from "../domain/run.ts";
import { escapeHtml, goldText } from "./html.ts";
import type { RunResult } from "./run-control.ts";

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface RunOwnerView {
  readonly uuid: string;
  readonly name: string;
  readonly availability: Availability;
  readonly preview: OwnerPreview;
}

export interface RunSetupView {
  /** As typed: checked before the run. */
  readonly weeks: string;
  readonly moveClock: boolean;
  readonly calendar: boolean;
  readonly turnDays: number;
  readonly owners: readonly RunOwnerView[];
  /** Opened after a clock jump made elsewhere: these days passed already. */
  readonly jump?: { readonly days: number };
}

const T = `${MODULE_ID}.run`;

const text = (s: string): string => escapeHtml(s);

function clockField(view: RunSetupView, l: Localize): string {
  if (view.jump) {
    const how = l(`${T}.jump.${view.calendar ? "calendar" : "manual"}`);
    return `<span class="hint">${text(`${l(`${T}.jump.passed`, { days: String(view.jump.days) })} ${how}`)}</span>`;
  }
  if (view.calendar)
    return `<span class="hint">${text(l(`${T}.calendar`, { days: String(view.turnDays) }))}</span>`;
  const checked = view.moveClock ? " checked" : "";
  return `<label><input type="checkbox" name="moveClock"${checked}> ${text(l(`${T}.moveClock`))}</label>`;
}

function availabilitySelect(owner: RunOwnerView, l: Localize): string {
  const options = AVAILABILITIES.map(
    (a) =>
      `<option value="${a}"${a === owner.availability ? " selected" : ""}>${text(l(`${T}.availability.${a}`))}</option>`,
  ).join("");
  const label = text(l(`${T}.where`, { name: owner.name }));
  return `<select data-ib-run-owner="${text(owner.uuid)}" aria-label="${label}">${options}</select>`;
}

function previewHtml(p: OwnerPreview, l: Localize): string {
  if (!p.givesOrders)
    return `<p class="hint">${text(l(`${T}.preview.maintains`))}</p>`;
  const orders = p.orders
    .map(
      (o) =>
        `<li>${text(l(`${T}.preview.order`, { week: String(o.week), room: o.room, label: o.label, gold: goldText(o.costGp) }))}</li>`,
    )
    .join("");
  const lines = [
    l(`${T}.preview.totals`, {
      count: String(p.orders.length),
      gold: goldText(p.totalGp),
      money: goldText(p.moneyGp),
    }),
    ...(p.shortGp > 0
      ? [l(`${T}.preview.short`, { gold: goldText(p.shortGp) })]
      : []),
    ...(p.held.length > 0
      ? [l(`${T}.preview.held`, { rooms: p.held.join(", ") })]
      : []),
  ];
  return `${orders ? `<ul class="ib-facts">${orders}</ul>` : ""}${lines.map((s) => `<p>${text(s)}</p>`).join("")}`;
}

/** An owner's preview, drawn again in place as the weeks are typed. */
export function ownerPreviewHtml(
  owner: RunOwnerView,
  view: RunSetupView,
  l: Localize,
): string {
  // After a jump in calendar mode the rooms moved already: no orders go out.
  return view.jump && view.calendar
    ? `<p class="hint">${text(l(`${T}.preview.noOrders`))}</p>`
    : previewHtml(owner.preview, l);
}

function ownerHtml(
  owner: RunOwnerView,
  view: RunSetupView,
  l: Localize,
): string {
  return [
    `<fieldset>`,
    `<legend>${text(owner.name)}</legend>`,
    `<div class="ib-row">${availabilitySelect(owner, l)}</div>`,
    `<div data-ib-run-preview="${text(owner.uuid)}">${ownerPreviewHtml(owner, view, l)}</div>`,
    `</fieldset>`,
  ].join("");
}

/** Play's words for the weeks typed; none counts as 0. */
export function playLabel(weeks: number | undefined, l: Localize): string {
  return l(`${T}.play`, { weeks: String(weeks ?? 0) });
}

/** The run's setup: weeks, the clock, each owner's availability and preview. */
export function runSetupHtml(view: RunSetupView, l: Localize): string {
  const weeks = readWeeks(view.weeks);
  const playable = weeks !== undefined && view.owners.length > 0;
  const owners =
    view.owners.length > 0
      ? view.owners.map((o) => ownerHtml(o, view, l)).join("")
      : `<p>${text(l(`${MODULE_ID}.console.empty`))}</p>`;
  // What typing the weeks changes is marked, to change in place.
  return [
    `<div class="ib-panel">`,
    `<p class="hint">${text(l(`${T}.intro`))}</p>`,
    `<div class="ib-row"><label>${text(l(`${T}.weeks`))} <input type="number" name="weeks" data-ib-run-weeks min="1" max="${String(MAX_WEEKS)}" step="1" value="${text(view.weeks)}" style="width: 5em"></label>${clockField(view, l)}</div>`,
    `<p class="hint" data-ib-run-bad${weeks === undefined ? "" : " hidden"}>${text(l(`${T}.badWeeks`, { max: String(MAX_WEEKS) }))}</p>`,
    owners,
    `<div><button type="button" class="ib-btn ib-primary" data-ib-run="play"${playable ? "" : " disabled"}><i class="fa-solid fa-forward" inert></i> <span data-ib-run-label>${text(playLabel(weeks, l))}</span></button></div>`,
    `</div>`,
  ].join("");
}

/** While the run plays: the week, and a button to stop after it. */
export function runningHtml(
  week: number,
  weeks: number,
  stopping: boolean,
  l: Localize,
): string {
  return [
    `<div class="ib-panel">`,
    `<p>${text(l(`${T}.running`, { week: String(week), weeks: String(weeks) }))}</p>`,
    `<div><button type="button" class="ib-btn" data-ib-run="stop"${stopping ? " disabled" : ""}><i class="fa-solid fa-stop" inert></i> ${text(l(`${T}.stopButton`))}</button></div>`,
    `</div>`,
  ].join("");
}

function resultText(result: RunResult, l: Localize): string {
  switch (result.kind) {
    case "done":
    case "stopped":
      return l(`${T}.result.${result.kind}`, { weeks: String(result.weeks) });
    case "failed": {
      const error =
        result.error instanceof Error
          ? result.error.message
          : String(result.error);
      return l(`${T}.result.failed`, { weeks: String(result.weeks), error });
    }
    default:
      return l(`${T}.result.${result.kind}`);
  }
}

/** How the run went, and a way back to the setup. */
export function doneHtml(result: RunResult, l: Localize): string {
  return [
    `<div class="ib-panel">`,
    `<p>${text(resultText(result, l))}</p>`,
    `<div><button type="button" class="ib-btn" data-ib-run="back"><i class="fa-solid fa-arrow-left" inert></i> ${text(l(`${T}.back`))}</button></div>`,
    `</div>`,
  ].join("");
}
