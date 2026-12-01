import { MODULE_ID } from "../constants.ts";
import {
  freeSlots,
  summarize,
  type BastionState,
  type BastionSummary,
  type FacilityCounts,
  type FacilityKind,
  type Slots,
  type StepFacility,
} from "../domain/next-steps.ts";
import type { RoomStatus } from "../domain/room-state.ts";
import { formatCoins } from "./coins-text.ts";
import { escapeHtml } from "./html.ts";
import { stepButtonHtml, stepText } from "./next-steps-view.ts";

/**
 * The middle of dnd5e's Bastion tab, drawn by the module
 * (docs/PLAN-UX.md 3.1): "Start your bastion" before any facility, then a
 * summary and a compact row per facility. Rows and pickers carry dnd5e's
 * own attributes, so dnd5e's sheet runs their actions, item menu and
 * order dialog. Every name is escaped.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface SheetRow {
  readonly facility: StepFacility;
  readonly uuid: string;
  readonly img: string;
  /** dnd5e's size key; empty when unknown. */
  readonly size: string;
  /** The order's days done and needed; null without one. */
  readonly progress: { readonly value: number; readonly max: number } | null;
}

/** How dnd5e's tab is shown. */
export interface SheetView {
  /** dnd5e's sheet can be edited: its pickers and orders work. */
  readonly editable: boolean;
  /** dnd5e's own lists are shown: the module draws only its card. */
  readonly native: boolean;
}

export interface SheetModel extends SheetView {
  readonly name: string;
  /** The length of a bastion turn. */
  readonly days: number;
  readonly slots: Readonly<Record<FacilityKind, Slots>>;
  readonly rows: readonly SheetRow[];
  /** Absent while the bastion actor isn't set up. */
  readonly summary?: BastionSummary;
}

/** What the entry reads for the tab; the chunk works out the rest. */
export interface SheetInput extends SheetView {
  readonly name: string;
  readonly days: number;
  readonly level: number;
  /** Facilities that count against dnd5e's limits, by kind. */
  readonly chosen: Readonly<Record<FacilityKind, number>>;
  /** dnd5e's `CONFIG.DND5E.facilities.advancement`, unchecked. */
  readonly advancement: unknown;
  readonly rows: readonly SheetRow[];
  /** Absent while the bastion actor isn't set up. */
  readonly state?: BastionState;
}

/** The model drawn, from what the entry read. */
export function sheetModel(input: SheetInput): SheetModel {
  const { level, chosen, advancement, state, ...rest } = input;
  const table = (advancement ?? {}) as {
    readonly basic?: unknown;
    readonly special?: unknown;
  };
  return {
    ...rest,
    slots: freeSlots(table, level, chosen),
    ...(state ? { summary: summarize(state) } : {}),
  };
}

const T = `${MODULE_ID}.sheet`;
const SIZES: ReadonlySet<string> = new Set(["cramped", "roomy", "vast"]);
const STATUS_ICON: Readonly<Record<RoomStatus | "held", string>> = {
  working: "fa-hammer",
  idle: "fa-pause",
  awaiting: "fa-coins",
  locked: "fa-lock",
  disabled: "fa-screwdriver-wrench",
  unbuilt: "fa-trowel-bricks",
  held: "fa-hourglass-half",
};
const COUNTED: readonly (keyof FacilityCounts)[] = [
  "working",
  "idle",
  "awaiting",
  "locked",
  "disabled",
  "unbuilt",
];

const icon = (name: string): string => `<i class="fa-solid ${name}" inert></i>`;

/** dnd5e's picker of a facility for a free slot, or to build a basic one. */
function pickerHtml(kind: FacilityKind, label: string, l: Localize): string {
  return `<li><button type="button" class="ib-choose" data-action="findItem" data-item-type="facility" data-facility-type="${kind}">${icon("fa-plus")} ${escapeHtml(l(`${T}.choose.${label}`))}</button></li>`;
}

function pickersHtml(model: SheetModel, kind: FacilityKind, l: Localize) {
  if (!model.editable) return "";
  const free = model.slots[kind].free;
  if (kind === "basic" && free === 0) return pickerHtml("basic", "build", l);
  return Array.from({ length: free }, () => pickerHtml(kind, kind, l)).join("");
}

/** A list's heading, as dnd5e draws its own. */
function headingHtml(model: SheetModel, kind: FacilityKind, l: Localize) {
  const label = kind === "basic" ? "Basic" : "Special";
  const fa = kind === "basic" ? "fa-chess-rook" : "fa-building-columns";
  const { value, max } = model.slots[kind];
  return `<h3 class="icon"><i class="fas ${fa}" inert></i><span class="roboto-upper">${escapeHtml(l(`DND5E.FACILITY.Types.${label}.Label.other`))}</span><span class="counter">${String(value)} &sol; ${String(max)}</span></h3>`;
}

function startHtml(model: SheetModel, l: Localize): string {
  const steps = [
    ["basic", { count: String(model.slots.basic.max) }],
    ["special", { count: String(model.slots.special.max) }],
    ["order", undefined],
  ] as const;
  const items = steps.map(
    ([key, data], i) =>
      `<li><span class="ib-num">${String(i + 1)}</span><div><strong>${escapeHtml(l(`${T}.start.${key}`, data))}</strong><span class="ib-muted">${escapeHtml(l(`${T}.start.${key}Hint`))}</span></div></li>`,
  );
  const intro = l(`${T}.start.intro`, {
    name: model.name,
    days: String(model.days),
  });
  return `<div class="ib-card"><h3 class="ib-card-title">${icon("fa-chess-rook")} ${escapeHtml(l(`${T}.start.title`))}</h3><p>${escapeHtml(intro)}</p><ol class="ib-steps">${items.join("")}</ol></div>`;
}

function countsLine(counts: FacilityCounts, l: Localize): string {
  const list = COUNTED.filter((k) => counts[k] > 0)
    .map((k) => l(`${T}.counts.${k}`, { count: String(counts[k]) }))
    .join(", ");
  return list
    ? `<p class="ib-counts">${escapeHtml(l(`${T}.countsLine`, { list }))}</p>`
    : "";
}

function openButton(l: Localize): string {
  return `<button type="button" class="ib-btn ib-primary" data-ib-open-bastion>${icon("fa-chess-rook")} ${escapeHtml(l(`${T}.open`))}</button>`;
}

function summaryHtml(summary: BastionSummary, l: Localize): string {
  const mode = l(`${MODULE_ID}.panel.mode.${summary.mode}`);
  const turn = l(`${T}.turn`, { turn: String(summary.turn), mode });
  const [first] = summary.steps;
  const next = first
    ? `<div class="ib-callout"><span><strong>${escapeHtml(l(`${MODULE_ID}.steps.next`))}</strong> ${escapeHtml(stepText(first, l))}</span>${stepButtonHtml(first, l)}</div>`
    : "";
  return [
    `<div class="ib-card">`,
    `<div class="ib-card-head"><span class="ib-badge">${icon("fa-hourglass-half")} ${escapeHtml(turn)}</span>`,
    `<span class="ib-purse">${escapeHtml(l(`${T}.purse`))} <strong>${escapeHtml(formatCoins(summary.purse, l))}</strong></span></div>`,
    countsLine(summary.counts, l),
    next,
    `<div class="ib-row">${openButton(l)}</div>`,
    `</div>`,
  ].join("");
}

function notReadyHtml(l: Localize): string {
  return `<div class="ib-card"><p class="ib-muted">${escapeHtml(l(`${MODULE_ID}.bastion.notReady`))}</p><div class="ib-row">${openButton(l)}</div></div>`;
}

function statusOf(f: StepFacility): RoomStatus | "held" {
  return f.status === "awaiting" && f.held ? "held" : f.status;
}

function stateHtml(row: SheetRow, l: Localize): string {
  const f = row.facility;
  // A basic facility with nothing to do needs no word.
  if (!f.special && f.status === "idle") return "";
  const status = statusOf(f);
  const badge = `<span class="ib-badge ib-st-${status}">${icon(STATUS_ICON[status])} ${escapeHtml(l(`${T}.status.${status}`))}</span>`;
  const { progress } = row;
  if (!progress || progress.max <= 0 || f.status !== "working") return badge;
  const done = Math.min(Math.max(progress.value, 0), progress.max);
  const pct = Math.round((done / progress.max) * 100);
  const days = l(`${T}.daysLeft`, { days: String(f.daysLeft) });
  return `${badge}<span class="ib-mini" role="progressbar" aria-valuemin="0" aria-valuemax="${String(progress.max)}" aria-valuenow="${String(done)}" aria-label="${escapeHtml(days)}"><span style="width: ${String(pct)}%"></span></span><span class="ib-muted">${escapeHtml(days)}</span>`;
}

function actionHtml(row: SheetRow, editable: boolean, l: Localize): string {
  const f = row.facility;
  if (f.owed && !f.held)
    return stepButtonHtml(
      { kind: "pay", facilityId: f.id, name: f.name, ...f.owed },
      l,
    );
  const can = !["disabled", "unbuilt", "awaiting", "locked"].includes(f.status);
  if (!editable || f.orders === 0 || !can) return "";
  const primary = f.status === "idle" ? " ib-primary" : "";
  const label = l(`${MODULE_ID}.steps.orderIn`, { facility: f.name });
  return `<button type="button" class="ib-btn rollable" data-action="useFacility"${primary ? ' data-ib-idle=""' : ""} aria-label="${escapeHtml(label)}">${escapeHtml(l(`${MODULE_ID}.steps.buttons.order`))}</button>`;
}

function rowHtml(row: SheetRow, editable: boolean, l: Localize): string {
  const f = row.facility;
  const id = escapeHtml(f.id);
  const size = SIZES.has(row.size)
    ? `<span class="ib-muted">${escapeHtml(l(`DND5E.FACILITY.Sizes.${row.size}`))}</span>`
    : "";
  return [
    `<li class="facility ib-frow" data-item-id="${id}" data-facility-id="${id}">`,
    `<img class="ib-thumb" src="${escapeHtml(row.img)}" alt="">`,
    `<div class="ib-frow-main"><div class="ib-frow-title"><a class="ib-frow-name" data-action="showDocument" data-uuid="${escapeHtml(row.uuid)}">${escapeHtml(f.name)}</a>${size}</div>`,
    `<div class="ib-frow-state">${stateHtml(row, l)}</div></div>`,
    `<div class="ib-frow-actions">${actionHtml(row, editable, l)}</div>`,
    `</li>`,
  ].join("");
}

function listHtml(model: SheetModel, kind: FacilityKind, l: Localize) {
  const rows = model.rows
    .filter((r) => r.facility.special === (kind === "special"))
    .map((r) => rowHtml(r, model.editable, l));
  const items = [...rows, pickersHtml(model, kind, l)].join("");
  return `<section class="ib-sheet-list">${headingHtml(model, kind, l)}<ul class="unlist ib-frows">${items}</ul></section>`;
}

/** The module's part of dnd5e's Bastion tab. */
export function sheetHtml(model: SheetModel, l: Localize): string {
  if (model.rows.length === 0 && !model.summary) {
    const start = startHtml(model, l);
    if (model.native) return start;
    return [
      start,
      listHtml(model, "basic", l),
      listHtml(model, "special", l),
    ].join("");
  }
  const card = model.summary ? summaryHtml(model.summary, l) : notReadyHtml(l);
  if (model.native) return card;
  return [
    card,
    listHtml(model, "special", l),
    listHtml(model, "basic", l),
  ].join("");
}
