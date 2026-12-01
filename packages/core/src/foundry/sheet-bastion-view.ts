import { MODULE_ID } from "../constants.ts";
import {
  freeSlots,
  summarize,
  type BastionState,
  type BastionSummary,
  type FacilityCounts,
  type FacilityKind,
  type Slots,
} from "../domain/next-steps.ts";
import { formatCoins } from "./coins-text.ts";
import { escapeHtml } from "./html.ts";
import { stepButtonHtml, stepText } from "./next-steps-view.ts";

/**
 * The middle of dnd5e's Bastion tab, drawn by the module
 * (docs/PLAN-UX.md 3.1): "Start your bastion" before any facility, then
 * the bastion's overview with "Manage bastion", which opens the Bastion
 * window, where the facilities are. dnd5e's pickers for free slots follow;
 * they carry dnd5e's own attributes, so dnd5e's sheet runs them. Every
 * name is escaped.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

/** How dnd5e's tab is shown. */
export interface SheetView {
  /** dnd5e's sheet can be edited: its pickers work. */
  readonly editable: boolean;
}

export interface SheetModel extends SheetView {
  readonly name: string;
  /** The length of a bastion turn. */
  readonly days: number;
  /** How many facilities the character has. */
  readonly facilities: number;
  readonly slots: Readonly<Record<FacilityKind, Slots>>;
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
  /** How many facilities the character has. */
  readonly facilities: number;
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

function pickersHtml(
  model: SheetModel,
  kinds: readonly FacilityKind[],
  l: Localize,
): string {
  if (!model.editable) return "";
  const items = kinds.map((kind) => {
    const free = model.slots[kind].free;
    if (kind === "basic" && free === 0) return pickerHtml("basic", "build", l);
    return Array.from({ length: free }, () => pickerHtml(kind, kind, l)).join(
      "",
    );
  });
  return `<ul class="unlist ib-pickers">${items.join("")}</ul>`;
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

/** The module's part of dnd5e's Bastion tab. */
export function sheetHtml(model: SheetModel, l: Localize): string {
  if (model.facilities === 0)
    return startHtml(model, l) + pickersHtml(model, ["basic", "special"], l);
  const card = model.summary ? summaryHtml(model.summary, l) : notReadyHtml(l);
  return card + pickersHtml(model, ["special", "basic"], l);
}
