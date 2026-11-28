import { MODULE_ID } from "../constants.ts";
import type { PresetSummary } from "../domain/preset-plan.ts";
import type { PresetState } from "../domain/preset-state.ts";
import { PLACEABLE_TYPES } from "../domain/room-geometry.ts";
import { escapeHtml } from "./html.ts";

/**
 * The room presets window's content (docs/PLAN-ROOM-PRESETS.md 4.6),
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

function summaryText(summary: PresetSummary | undefined, l: Localize): string {
  if (!summary) return l(`${T}.notCaptured`);
  const counts = PLACEABLE_TYPES.flatMap((type) => {
    const count = summary.counts[type];
    return count ? [l(`${T}.types.${type}`, { count: String(count) })] : [];
  });
  const parts = [
    counts.length > 0 ? counts.join(", ") : l(`${T}.empty`),
    ...(summary.missing > 0
      ? [l(`${T}.missing`, { count: String(summary.missing) })]
      : []),
    ...(summary.duplicates > 0
      ? [l(`${T}.duplicates`, { count: String(summary.duplicates) })]
      : []),
  ];
  return parts.join("; ");
}

function button(
  action: string,
  row: PresetRow,
  label: string,
  enabled: boolean,
): string {
  const state = escapeHtml(row.state);
  const disabled = enabled ? "" : " disabled";
  return `<button type="button" data-ib-preset="${action}" data-ib-state="${state}" aria-label="${escapeHtml(label)}"${disabled}>`;
}

function rowHtml(row: PresetRow, l: Localize): string {
  const name = stateLabel(row.state, l);
  const captured = row.summary !== undefined;
  const act = (action: string, enabled = captured): string =>
    `${button(action, row, l(`${T}.${action}.label`, { state: name }), enabled)}${escapeHtml(l(`${T}.${action}.name`))}</button>`;
  const forget = (row.summary?.missing ?? 0) > 0 ? act("forget") : "";
  return [
    `<li class="ib-row ib-preset">`,
    `<span class="ib-grow"><strong>${escapeHtml(name)}</strong>`,
    ` <span class="ib-muted">${escapeHtml(summaryText(row.summary, l))}</span></span>`,
    act("capture", true),
    act("show"),
    act("clear"),
    forget,
    `</li>`,
  ].join("");
}

function headerHtml(view: PresetsView, l: Localize): string {
  const now = view.now
    ? l(`${T}.now`, { state: stateLabel(view.now, l) })
    : l(`${T}.nowUnknown`);
  const showing = view.showing
    ? l(`${T}.showing`, { state: stateLabel(view.showing, l) })
    : l(`${T}.showingNone`);
  const where = l(`${T}.where`, {
    room: view.room,
    owner: view.owner,
    scene: view.scene,
  });
  const notes = [
    ...(view.automatic ? [] : [l(`${T}.manual`)]),
    ...(view.dropped > 0
      ? [l(`${T}.dropped`, { count: String(view.dropped) })]
      : []),
  ].map((n) => `<p class="ib-muted">${escapeHtml(n)}</p>`);
  return [
    `<section class="ib-section">`,
    `<p><strong>${escapeHtml(where)}</strong></p>`,
    `<p>${escapeHtml(now)} ${escapeHtml(showing)}</p>`,
    ...notes,
    `<button type="button" data-ib-preset="current">${escapeHtml(l(`${T}.current`))}</button>`,
    `</section>`,
  ].join("");
}

export function presetsHtml(view: PresetsView, l: Localize): string {
  return [
    `<p class="hint">${escapeHtml(l(`${T}.intro`))}</p>`,
    headerHtml(view, l),
    `<ul class="ib-list" aria-label="${escapeHtml(l(`${T}.states.label`))}">`,
    ...view.rows.map((row) => rowHtml(row, l)),
    `</ul>`,
  ].join("");
}
