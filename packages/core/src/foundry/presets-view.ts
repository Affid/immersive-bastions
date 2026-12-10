import { MODULE_ID } from "../constants.ts";
import type { PresetSummary } from "../domain/preset-plan.ts";
import type { PresetState } from "../domain/preset-state.ts";
import { PLACEABLE_TYPES } from "../domain/room-geometry.ts";
import { escapeHtml } from "./html.ts";

/**
 * The room presets window's content (docs/PLAN.md 8.8),
 * built in code: the room, its state now and the state shown, then a row
 * per state with Capture, Show, Clear and, when placeables are gone,
 * Forget missing. Every name is escaped; every button names its state for
 * screen readers.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface PresetRow {
  readonly state: PresetState;
  /** Undefined when the state has no capture. */
  readonly summary: PresetSummary | undefined;
}

export interface PresetsView {
  /** The facility's name, or the region's when the facility is gone. */
  readonly room: string;
  readonly owner: string;
  readonly scene: string;
  /** The facility's state now; undefined when it is gone. */
  readonly now: PresetState | undefined;
  /** The state the room last showed. */
  readonly showing: PresetState | undefined;
  /** Whether rooms take their presets on their own (setting). */
  readonly automatic: boolean;
  /** Stored entries dropped as malformed. */
  readonly dropped: number;
  readonly rows: readonly PresetRow[];
}

const T = `${MODULE_ID}.presets`;

export function stateLabel(state: PresetState, l: Localize): string {
  if (!state.startsWith("working:")) return l(`${T}.states.${state}`);
  const order = state.slice("working:".length);
  return l(`${T}.states.workingOrder`, {
    order: l(`DND5E.FACILITY.Orders.${order}.present`),
  });
}

/** What a capture holds, each part a chip; missing and doubled ones marked. */
function summaryHtml(summary: PresetSummary | undefined, l: Localize): string {
  if (!summary)
    return `<span class="ib-muted">${escapeHtml(l(`${T}.notCaptured`))}</span>`;
  const counts = PLACEABLE_TYPES.flatMap((type) => {
    const count = summary.counts[type];
    return count ? [l(`${T}.types.${type}`, { count: String(count) })] : [];
  });
  const marked = [
    ...(summary.missing > 0
      ? [l(`${T}.missing`, { count: String(summary.missing) })]
      : []),
    ...(summary.duplicates > 0
      ? [l(`${T}.duplicates`, { count: String(summary.duplicates) })]
      : []),
  ];
  const chip = (text: string, cls = "ib-chip"): string =>
    `<span class="${cls}">${escapeHtml(text)}</span>`;
  return [
    ...(counts.length > 0 ? counts : [l(`${T}.empty`)]).map((t) => chip(t)),
    ...marked.map((t) => chip(t, "ib-chip ib-st-awaiting")),
  ].join("");
}

function button(
  action: string,
  row: PresetRow,
  label: string,
  options: { readonly enabled: boolean; readonly primary: boolean },
): string {
  const state = escapeHtml(row.state);
  const disabled = options.enabled ? "" : " disabled";
  const cls = options.primary ? "ib-btn ib-primary" : "ib-btn";
  return `<button type="button" class="${cls}" data-ib-preset="${action}" data-ib-state="${state}" aria-label="${escapeHtml(label)}"${disabled}>`;
}

function rowHtml(row: PresetRow, l: Localize): string {
  const name = stateLabel(row.state, l);
  const captured = row.summary !== undefined;
  const act = (action: string, enabled = captured, primary = false): string =>
    `${button(action, row, l(`${T}.${action}.label`, { state: name }), { enabled, primary })}${escapeHtml(l(`${T}.${action}.name`))}</button>`;
  const forget = (row.summary?.missing ?? 0) > 0 ? act("forget") : "";
  return [
    `<li class="ib-preset">`,
    `<span class="ib-head-main ib-grow"><strong>${escapeHtml(name)}</strong>`,
    `<span class="ib-row">${summaryHtml(row.summary, l)}</span></span>`,
    `<span class="ib-row">${forget}${act("capture", true, !captured)}${act("show")}${act("clear")}</span>`,
    `</li>`,
  ].join("");
}

const badge = (cls: string, icon: string, text: string): string =>
  `<span class="ib-badge ${cls}"><i class="fa-solid ${icon}" inert></i> ${escapeHtml(text)}</span>`;

function headerHtml(view: PresetsView, l: Localize): string {
  const now = view.now
    ? l(`${T}.now`, { state: stateLabel(view.now, l) })
    : l(`${T}.nowUnknown`);
  const showing = view.showing
    ? l(`${T}.showing`, { state: stateLabel(view.showing, l) })
    : l(`${T}.showingNone`);
  const where = view.owner
    ? l(`${T}.where`, { owner: view.owner, scene: view.scene })
    : l(`${T}.on`, { scene: view.scene });
  const nowCls = view.now ? "ib-st-working" : "ib-st-idle";
  const notes = [
    ...(view.automatic ? [] : [l(`${T}.manual`)]),
    ...(view.dropped > 0
      ? [l(`${T}.dropped`, { count: String(view.dropped) })]
      : []),
  ].map((n) => `<p class="ib-muted">${escapeHtml(n)}</p>`);
  return [
    `<section class="ib-card">`,
    `<h3 class="ib-card-title">${escapeHtml(view.room)}</h3>`,
    `<p class="ib-muted">${escapeHtml(where)}</p>`,
    `<div class="ib-row"><span class="ib-row ib-grow">${badge(nowCls, "fa-hourglass-half", now)}${badge("ib-st-idle", "fa-eye", showing)}</span>`,
    `<button type="button" class="ib-btn" data-ib-preset="current">${escapeHtml(l(`${T}.current`))}</button></div>`,
    ...notes,
    `</section>`,
  ].join("");
}

export function presetsHtml(view: PresetsView, l: Localize): string {
  return [
    `<p class="hint">${escapeHtml(l(`${T}.intro`))}</p>`,
    headerHtml(view, l),
    `<h3 class="ib-label">${escapeHtml(l(`${T}.states.label`))}</h3>`,
    `<ul class="ib-next" aria-label="${escapeHtml(l(`${T}.states.label`))}">`,
    ...view.rows.map((row) => rowHtml(row, l)),
    `</ul>`,
  ].join("");
}
