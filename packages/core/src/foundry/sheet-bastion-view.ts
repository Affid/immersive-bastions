import { MODULE_ID } from "../constants.ts";
import {
  freeSlots,
  summarize,
  type BastionState,
  type BastionSummary,
  type FacilityKind,
  type Slots,
} from "../domain/next-steps.ts";
import type { RoomStatus } from "../domain/room-state.ts";
import { escapeHtml } from "./html.ts";
import {
  chooseButton,
  guideButton,
  openButton,
  overviewHtml,
} from "./sheet-overview-view.ts";

/**
 * The middle of dnd5e's Bastion tab, drawn by the module
 * (docs/PLAN.md 8.9): "Start your bastion" until the first special
 * facility, its choosing steps counting what is chosen and carrying
 * dnd5e's own picker; then the bastion's overview
 * (`sheet-overview-view.ts`). Every name is escaped.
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

/** A facility at a glance, as its tile on the overview shows it. */
export interface SheetTile {
  readonly id: string;
  readonly name: string;
  /** dnd5e's picture of the facility; empty for none. */
  readonly img: string;
  readonly special: boolean;
  readonly status: RoomStatus;
  /** Held until a GM accepts or resets its order. */
  readonly held?: boolean;
  /** The order's days done and needed; null without one. */
  readonly progress: { readonly value: number; readonly max: number } | null;
  /** What the end of the bastion turn does to it, in words. */
  readonly outcome: string;
  /** Its trade, a line each (`trade-text.ts`). */
  readonly trade?: readonly string[];
  /** Its defenders of their places; absent without either. */
  readonly defenders?: { readonly count: number; readonly max: number };
}

/** The bastion's people, over all its facilities. */
export interface SheetStaff {
  readonly hirelings: number;
  readonly defenders: number;
  /** The defenders' places. */
  readonly defenderMax: number;
}

interface SheetCommon extends SheetView {
  readonly name: string;
  /** The length of a bastion turn. */
  readonly days: number;
  /** Every facility the character has, as the entry read it. */
  readonly tiles: readonly SheetTile[];
  readonly staff: SheetStaff;
}

export interface SheetModel extends SheetCommon {
  readonly slots: Readonly<Record<FacilityKind, Slots>>;
  /** Absent while the bastion actor isn't set up. */
  readonly summary?: BastionSummary;
}

/** What the entry reads for the tab; the chunk works out the rest. */
export interface SheetInput extends SheetCommon {
  readonly level: number;
  /** Facilities that count against dnd5e's limits, by kind. */
  readonly chosen: Readonly<Record<FacilityKind, number>>;
  /** dnd5e's `CONFIG.DND5E.facilities.advancement`, unchecked. */
  readonly advancement: unknown;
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

const icon = (name: string): string => `<i class="fa-solid ${name}" inert></i>`;

/** A numbered step: ticked off when done, with what it offers at its end. */
function stepHtml(
  n: number,
  done: boolean,
  title: string,
  hint: string,
  end: string,
): string {
  const mark = done ? icon("fa-check") : String(n);
  return `<li${done ? ' class="ib-done"' : ""}><span class="ib-num">${mark}</span><div><strong>${escapeHtml(title)}</strong><span class="ib-muted">${escapeHtml(hint)}</span></div><div class="ib-row">${end}</div></li>`;
}

/** Choosing a kind of facility: how many are chosen, and dnd5e's picker. */
function chooseStep(
  n: number,
  kind: FacilityKind,
  model: SheetModel,
  l: Localize,
): string {
  const { value, max, free } = model.slots[kind];
  const count = l(`${T}.start.chosen`, {
    value: String(value),
    max: String(max),
  });
  const pick = model.editable && free > 0 ? chooseButton(kind, l, true) : "";
  return stepHtml(
    n,
    max > 0 && free === 0,
    l(`${T}.start.${kind}`, { count: String(max) }),
    l(`${T}.start.${kind}Hint`),
    `<span class="ib-count">${escapeHtml(count)}</span>${pick}`,
  );
}

function startHtml(model: SheetModel, l: Localize): string {
  const steps = [
    chooseStep(1, "basic", model, l),
    chooseStep(2, "special", model, l),
    stepHtml(
      3,
      false,
      l(`${T}.start.order`),
      l(`${T}.start.orderHint`),
      openButton(l, model.tiles.length > 0),
    ),
  ];
  const intro = l(`${T}.start.intro`, {
    name: model.name,
    days: String(model.days),
  });
  const title = `<h3 class="ib-card-title">${icon("fa-chess-rook")} ${escapeHtml(l(`${T}.start.title`))}</h3>`;
  return `<div class="ib-card"><div class="ib-row">${title}<span class="ib-end">${guideButton(l)}</span></div><p>${escapeHtml(intro)}</p><ol class="ib-steps">${steps.join("")}</ol></div>`;
}

function notReadyHtml(l: Localize): string {
  return `<div class="ib-card"><p class="ib-muted">${escapeHtml(l(`${MODULE_ID}.bastion.notReady`))}</p><div class="ib-row">${openButton(l)}</div></div>`;
}

/** The module's part of dnd5e's Bastion tab. */
export function sheetHtml(model: SheetModel, l: Localize): string {
  if (!model.tiles.some((t) => t.special)) return startHtml(model, l);
  return model.summary
    ? overviewHtml(model, model.summary, l)
    : notReadyHtml(l);
}
