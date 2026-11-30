import { MODULE_ID } from "../constants.ts";
import type { EventKind } from "../domain/events.ts";
import type { BastionForecast, RoomForecast } from "../domain/forecast.ts";
import type { Presence } from "../domain/turn-mode.ts";
import type { ConsoleRow } from "./forecast-read.ts";
import { outcomeText } from "./outcome-text.ts";
import { escapeHtml } from "./html.ts";
import type { RoomVisit } from "./room-visits.ts";
import type { ResearchRequest } from "../domain/research-requests.ts";
import { researchItemsHtml } from "./research-list.ts";

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

/** An event held for the GM's Apply or Dismiss (docs/PLAN.md 8.7). */
export interface HeldRow {
  readonly id: string;
  readonly event: EventKind;
}

/** A character's row, with the casters visiting its bastion. */
export interface ConsoleViewRow extends ConsoleRow {
  /** Events held for the GM, oldest first. */
  readonly held?: readonly HeldRow[];
  readonly visits?: readonly RoomVisit[];
  /** Research waiting for the GM (docs/PLAN.md 8.6). */
  readonly research?: readonly ResearchRequest[];
  /** Training choices waiting for the owner (M6 part 2). */
  readonly trainings?: number;
  /** The Observatory's and Theater's choices waiting for the owner. */
  readonly restChoices?: number;
  /** Fortify Self under way (M6 part 2). */
  readonly meditation?: { readonly room: string; readonly days: number };
}

export interface ConsoleView {
  readonly rows: readonly ConsoleViewRow[];
  /** The length of a bastion turn. */
  readonly days: number;
  /** The rows the GM has open, by character uuid. */
  readonly open: ReadonlySet<string>;
  /** "Play through weeks" can be opened from here. */
  readonly run?: boolean;
  /** Each character's roster can be opened from its row. */
  readonly roster?: boolean;
  /** Each character's Bastion window can be opened from its row. */
  readonly bastion?: boolean;
  /** The adoption wizard can be opened. */
  readonly adopt?: boolean;
}

const T = `${MODULE_ID}.console`;

// The module has no stylesheet.
const COLUMN = "display: flex; flex-direction: column; gap: 0.5em";
const FACTS = "margin: 0.25em 0 0.5em 1.25em; padding: 0";
const CELL = "text-align: left; vertical-align: top; padding: 0.15em 0.5em";

function presenceKey(p: Presence): string {
  if (p.outOfCommission) return "outOfCommission";
  if (p.away) return p.canCommunicate ? "awayInTouch" : "away";
  return "present";
}

function endKey(f: BastionForecast): string {
  if (!f.maintains) return "none";
  return f.rollsEvent ? "maintainRoll" : "maintain";
}

function neglectFacts(f: BastionForecast, l: Localize): string[] {
  if (f.abandoned) return [l(`${T}.neglect.abandoned`)];
  return [
    ...(f.idleTurns > 0
      ? [l(`${T}.neglect.count`, { count: String(f.idleTurns) })]
      : []),
    ...(f.neglect === "none" ? [] : [l(`${T}.neglect.${f.neglect}`)]),
  ];
}

const counted = (n: number, key: string, l: Localize): string[] =>
  n > 0 ? [l(`${T}.${key}`, { count: String(n) })] : [];

/** The bastion's state as short lines, leaving out what doesn't apply. */
function facts(f: BastionForecast, l: Localize): readonly string[] {
  return [
    l(`${T}.presence.${presenceKey(f.presence)}`),
    `${l(`${T}.turn.${f.mode}`)}. ${l(`${T}.end.${endKey(f)}`)}`,
    ...(f.eventRolled ? [l(`${T}.eventRolled`)] : []),
    ...neglectFacts(f, l),
    ...(f.unpaid.count > 0
      ? [
          l(`${T}.unpaid`, {
            count: String(f.unpaid.count),
            gold: String(f.unpaid.totalGp),
          }),
        ]
      : []),
    ...counted(f.locked, "locked", l),
    ...counted(f.undelivered, "undelivered", l),
    ...counted(f.choices, "choices", l),
  ];
}

function roomRow(room: RoomForecast, l: Localize): string {
  const text = [
    outcomeText(room.outcome, l),
    ...(room.locked ? [l(`${T}.outcome.locked`)] : []),
  ].join(" ");
  return `<tr><td style="${CELL}">${escapeHtml(room.name)}</td><td style="${CELL}">${escapeHtml(text)}</td></tr>`;
}

function roomsTable(rooms: readonly RoomForecast[], l: Localize): string {
  if (rooms.length === 0) return "";
  return [
    `<table style="width: 100%; border-collapse: collapse">`,
    `<thead><tr><th style="${CELL}">${escapeHtml(l(`${T}.room`))}</th><th style="${CELL}">${escapeHtml(l(`${T}.next`))}</th></tr></thead>`,
    `<tbody>${rooms.map((r) => roomRow(r, l)).join("")}</tbody>`,
    `</table>`,
  ].join("");
}

/** Which windows a row's buttons open. */
interface RowButtons {
  readonly roster: boolean;
  readonly bastion: boolean;
}

function rowButtons(row: ConsoleRow, which: RowButtons, l: Localize): string {
  const uuid = escapeHtml(row.uuid);
  const buttons = [
    ...(which.bastion
      ? [
          `<button type="button" data-ib-bastion="${uuid}"><i class="fa-solid fa-chess-rook" inert></i> ${escapeHtml(l(`${MODULE_ID}.bastion.open`))}</button>`,
        ]
      : []),
    ...(which.roster
      ? [
          `<button type="button" data-ib-roster="${uuid}"><i class="fa-solid fa-users" inert></i> ${escapeHtml(l(`${MODULE_ID}.roster.open`))}</button>`,
        ]
      : []),
  ];
  return buttons.length > 0
    ? `<p style="margin: 0 0 0.5em; display: flex; gap: 0.5em">${buttons.join("")}</p>`
    : "";
}

/** "For the GM": the character's waiting research, with its buttons. */
function researchList(
  uuid: string,
  research: readonly ResearchRequest[],
  l: Localize,
): string {
  if (research.length === 0) return "";
  const title = escapeHtml(l(`${MODULE_ID}.research.panel.gm`));
  return `<h4>${title}</h4><ul class="ib-list">${researchItemsHtml(uuid, research, true, l)}</ul>`;
}

function heldButton(id: string, action: string, key: string, l: Localize) {
  const icon = action === "apply" ? "fa-check" : "fa-xmark";
  const label = escapeHtml(l(`${MODULE_ID}.events.buttons.${key}`));
  return `<button type="button" data-ib-choice="${action}" data-ib-choice-id="${escapeHtml(id)}"><i class="fa-solid ${icon}" inert></i> <span>${label}</span></button>`;
}

/** "Events to confirm": each held event with Apply and Dismiss. */
function heldList(held: readonly HeldRow[], l: Localize): string {
  if (held.length === 0) return "";
  const items = held.map((h) => {
    const name = escapeHtml(l(`${MODULE_ID}.events.names.${h.event}`));
    const buttons = `${heldButton(h.id, "apply", "apply", l)}${heldButton(h.id, "decline", "dismiss", l)}`;
    return `<li>${name}<div class="card-buttons" data-ib-choice-box>${buttons}</div></li>`;
  });
  return `<h4>${escapeHtml(l(`${T}.held`))}</h4><ul class="ib-list">${items.join("")}</ul>`;
}

const benefitLines = (row: ConsoleViewRow, l: Localize): string[] => [
  ...counted(row.trainings ?? 0, "trainings", l),
  ...counted(row.restChoices ?? 0, "restChoices", l),
  ...(row.meditation
    ? [
        l(`${T}.meditation`, {
          room: row.meditation.room,
          days: String(row.meditation.days),
        }),
      ]
    : []),
];

const visitLines = (row: ConsoleViewRow, l: Localize): string[] =>
  (row.visits ?? []).map((v) =>
    l(`${T}.visit`, { room: v.room, days: String(v.daysLeft) }),
  );

function rowHtml(
  row: ConsoleViewRow,
  open: boolean,
  which: RowButtons,
  l: Localize,
): string {
  const name = `<strong>${escapeHtml(row.name)}</strong>`;
  const f = row.forecast;
  if (!f) return `<p>${name}: ${escapeHtml(l(`${T}.noBastion`))}</p>`;
  const research = row.research ?? [];
  const summary = [
    l(`${T}.turn.${f.mode}`),
    ...(f.presence.away || f.presence.outOfCommission
      ? [l(`${T}.presence.${presenceKey(f.presence)}`)]
      : []),
    ...counted(research.length, "research", l),
    ...counted(row.held?.length ?? 0, "heldCount", l),
  ].join(", ");
  const lines = [...facts(f, l), ...visitLines(row, l), ...benefitLines(row, l)]
    .map((line) => `<li>${escapeHtml(line)}</li>`)
    .join("");
  return [
    `<details data-ib-row="${escapeHtml(row.uuid)}"${open ? " open" : ""}>`,
    `<summary>${name}: ${escapeHtml(summary)}</summary>`,
    `<ul style="${FACTS}">${lines}</ul>`,
    rowButtons(row, which, l),
    researchList(row.uuid, research, l),
    heldList(row.held ?? [], l),
    roomsTable(f.rooms, l),
    `</details>`,
  ].join("");
}

/** The Turn Console's content: one row per character, opening to its rooms. */
export function consoleHtml(view: ConsoleView, l: Localize): string {
  const rows =
    view.rows.length === 0
      ? `<p>${escapeHtml(l(`${T}.empty`))}</p>`
      : view.rows
          .map((r) =>
            rowHtml(
              r,
              view.open.has(r.uuid),
              { roster: view.roster === true, bastion: view.bastion === true },
              l,
            ),
          )
          .join("");
  const adopt = view.adopt
    ? `<button type="button" data-ib-console="adopt"><i class="fa-solid fa-clipboard-list" inert></i> ${escapeHtml(l(`${T}.adopt`))}</button>`
    : "";
  const applyAll = view.rows.some((r) => (r.held?.length ?? 0) > 0)
    ? `<button type="button" data-ib-console="apply-all"><i class="fa-solid fa-check-double" inert></i> ${escapeHtml(l(`${T}.applyAll`))}</button>`
    : "";
  return [
    `<div class="immersive-bastions-console" style="${COLUMN}">`,
    `<p class="hint">${escapeHtml(l(`${T}.intro`, { days: String(view.days) }))}</p>`,
    `<div style="display: flex; flex-wrap: wrap; gap: 0.5em"><button type="button" data-ib-console="advance"><i class="fa-solid fa-chess-rook" inert></i> ${escapeHtml(l(`${T}.advance`))}</button>${view.run ? `<button type="button" data-ib-console="run"><i class="fa-solid fa-forward" inert></i> ${escapeHtml(l(`${T}.run`))}</button>` : ""}${applyAll}${adopt}</div>`,
    rows,
    `</div>`,
  ].join("");
}
