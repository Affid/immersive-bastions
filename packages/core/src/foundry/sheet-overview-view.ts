import { MODULE_ID } from "../constants.ts";
import type {
  BastionSummary,
  FacilityCounts,
  FacilityKind,
} from "../domain/next-steps.ts";
import { formatCoins } from "./coins-text.ts";
import { badgeStatus, statusBadgeHtml } from "./facility-status.ts";
import { escapeHtml, slotsHtml } from "./html.ts";
import { stepButtonHtml, stepText } from "./next-steps-view.ts";
import type {
  SheetModel,
  SheetStaff,
  SheetTile,
} from "./sheet-bastion-view.ts";

/**
 * The bastion's overview on dnd5e's Bastion tab (docs/PLAN.md 8.9):
 * the bastion turn and what waits as badges, with Manage bastion; four
 * figures in dnd5e's stat style; the next steps, up to three, a free
 * slot among them with dnd5e's own picker; and a tile per facility
 * saying what the end of the turn does to it, which opens the Bastion
 * window at that facility. Every name is escaped.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.sheet`;
/** The most next steps the overview lists; the window has them all. */
const MAX_STEPS = 3;
/** Counts that need someone, shown as badges beside the turn. */
const WAITING: readonly (keyof FacilityCounts)[] = [
  "awaiting",
  "locked",
  "disabled",
  "unbuilt",
];

const icon = (name: string): string => `<i class="fa-solid ${name}" inert></i>`;

/** dnd5e's picker of a facility, run by dnd5e's sheet from its attributes. */
export function chooseButton(
  kind: FacilityKind,
  l: Localize,
  primary: boolean,
): string {
  const cls = primary ? "ib-btn ib-primary" : "ib-btn";
  return `<button type="button" class="${cls}" data-action="findItem" data-item-type="facility" data-facility-type="${kind}" aria-label="${escapeHtml(l(`${T}.choose.${kind}`))}">${escapeHtml(l(`${T}.choose.button`))}</button>`;
}

/** Manage bastion, which opens the Bastion window; off until it has use. */
export function openButton(l: Localize, enabled = true): string {
  const off = enabled ? "" : " disabled";
  return `<button type="button" class="ib-btn ib-primary" data-ib-open-bastion${off}>${icon("fa-chess-rook")} ${escapeHtml(l(`${T}.open`))}</button>`;
}

/** "How bastions work": the Bastion window's Guide tab. */
export function guideButton(l: Localize): string {
  return `<button type="button" class="ib-btn" data-ib-open-guide>${icon("fa-circle-question")} ${escapeHtml(l(`${MODULE_ID}.guide.open`))}</button>`;
}

function topHtml(summary: BastionSummary, l: Localize): string {
  const mode = l(`${MODULE_ID}.panel.mode.${summary.mode}`);
  const turn = l(`${T}.turn`, { turn: String(summary.turn), mode });
  const waiting = WAITING.filter((k) => summary.counts[k] > 0).map(
    (k) =>
      `<span class="ib-badge ib-st-${k}">${escapeHtml(l(`${T}.counts.${k}`, { count: String(summary.counts[k]) }))}</span>`,
  );
  return `<div class="ib-row"><span class="ib-row ib-grow"><span class="ib-badge">${icon("fa-hourglass-half")} ${escapeHtml(turn)}</span>${waiting.join("")}</span><span class="ib-end ib-row">${guideButton(l)}${openButton(l)}</span></div>`;
}

function stat(value: string, label: string, note = ""): string {
  const small = note ? `<small>${escapeHtml(note)}</small>` : "";
  return `<div class="ib-stat"><strong>${escapeHtml(value)}</strong><span>${escapeHtml(label)}</span>${small}</div>`;
}

/** "5 / 12": the defenders of their places, or alone without places. */
const defendersFigure = ({ defenders, defenderMax }: SheetStaff): string =>
  defenderMax > 0
    ? `${String(defenders)} / ${String(defenderMax)}`
    : String(defenders);

function statsHtml(
  model: SheetModel,
  summary: BastionSummary,
  l: Localize,
): string {
  const { basic, special } = model.slots;
  const stats = [
    stat(formatCoins(summary.purse, l), l(`${T}.purse`)),
    stat(
      `${String(special.value)} / ${String(special.max)}`,
      l("DND5E.FACILITY.Types.Special.Label.other"),
      l(`${T}.basicCount`, { count: String(basic.value) }),
    ),
    stat(
      String(model.staff.hirelings),
      l("DND5E.FACILITY.FIELDS.hirelings.max.label"),
    ),
    stat(
      defendersFigure(model.staff),
      l("DND5E.FACILITY.FIELDS.defenders.max.label"),
    ),
  ];
  return `<div class="ib-stats">${stats.join("")}</div>`;
}

interface Line {
  readonly text: string;
  readonly button: (primary: boolean) => string;
}

/** Free slots as steps, special ones first, on a sheet that can be edited. */
function freeLines(model: SheetModel, l: Localize): readonly Line[] {
  if (!model.editable) return [];
  return (["special", "basic"] as const)
    .filter((kind) => model.slots[kind].free > 0)
    .map((kind) => ({
      text: l(`${T}.free.${kind}`, { count: String(model.slots[kind].free) }),
      button: (primary) => chooseButton(kind, l, primary),
    }));
}

function nextHtml(
  model: SheetModel,
  summary: BastionSummary,
  l: Localize,
): string {
  const lines: readonly Line[] = [
    ...summary.steps.map((step) => ({
      text: stepText(step, l),
      button: (primary: boolean) => stepButtonHtml(step, l, primary),
    })),
    ...freeLines(model, l),
  ].slice(0, MAX_STEPS);
  const items = lines.map(
    (line, i) =>
      `<li${i === 0 ? ' class="ib-first"' : ""}><span class="ib-grow">${escapeHtml(line.text)}</span>${line.button(i === 0)}</li>`,
  );
  return `<div><h4 class="ib-label">${escapeHtml(l(`${MODULE_ID}.steps.title`))}</h4><ul class="ib-next">${items.join("")}</ul></div>`;
}

function progressHtml(tile: SheetTile): string {
  const { progress } = tile;
  if (!progress || progress.max <= 0) return "";
  const done = Math.min(Math.max(progress.value, 0), progress.max);
  const pct = Math.round((done / progress.max) * 100);
  return `<span class="ib-progress"><span style="width: ${String(pct)}%"></span></span>`;
}

/** The tile's trade, then its defenders as slots of their places. */
function figuresHtml(tile: SheetTile, l: Localize): string {
  const trade = (tile.trade ?? []).map(
    (line) => `<span>${escapeHtml(line)}</span>`,
  );
  const staff = tile.defenders;
  if (!staff) return trade.join("");
  const data = { count: String(staff.count), max: String(staff.max) };
  const text = escapeHtml(l(`${MODULE_ID}.bastion.rooms.defenders`, data));
  const slots = slotsHtml(staff.count, staff.max);
  return [...trade, `<span class="ib-slots">${slots} ${text}</span>`].join("");
}

/**
 * A facility's tile: its picture and name, its state, its progress, what
 * the turn's end does, its trade and its defenders. A basic facility with
 * nothing under way is named as such.
 */
function tileHtml(tile: SheetTile, l: Localize): string {
  const img = tile.img
    ? `<img class="ib-fart-img" src="${escapeHtml(tile.img)}" alt="">`
    : "";
  const quiet = !tile.special && tile.status === "idle";
  const state = quiet
    ? `<span class="ib-muted">${escapeHtml(l("DND5E.FACILITY.Types.Basic.Label.one"))}</span>`
    : statusBadgeHtml(badgeStatus(tile), l);
  const outcome =
    tile.special && tile.outcome
      ? `<span>${escapeHtml(tile.outcome)}</span>`
      : "";
  const title = escapeHtml(l(`${T}.tileOf`, { facility: tile.name }));
  return `<li><button type="button" class="ib-tile" data-ib-tile="${escapeHtml(tile.id)}" title="${title}"><span class="ib-fart">${img}<strong>${escapeHtml(tile.name)}</strong></span><span class="ib-tbody">${state}${progressHtml(tile)}${outcome}${figuresHtml(tile, l)}</span></button></li>`;
}

function tilesHtml(tiles: readonly SheetTile[], l: Localize): string {
  const ordered = [...tiles].sort(
    (a, b) => Number(b.special) - Number(a.special),
  );
  return `<div><h4 class="ib-label">${escapeHtml(l(`${T}.atTurnEnd`))}</h4><ul class="ib-tiles">${ordered.map((t) => tileHtml(t, l)).join("")}</ul></div>`;
}

/** The bastion at a glance, once it has a special facility. */
export function overviewHtml(
  model: SheetModel,
  summary: BastionSummary,
  l: Localize,
): string {
  return [
    `<div class="ib-card ib-overview">`,
    topHtml(summary, l),
    statsHtml(model, summary, l),
    nextHtml(model, summary, l),
    tilesHtml(model.tiles, l),
    `</div>`,
  ].join("");
}
