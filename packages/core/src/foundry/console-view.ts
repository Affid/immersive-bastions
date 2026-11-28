import { MODULE_ID } from "../constants.ts";
import type {
  BastionForecast,
  RoomForecast,
  RoomOutcome,
} from "../domain/forecast.ts";
import type { Presence } from "../domain/turn-mode.ts";
import type { ConsoleRow } from "./forecast-read.ts";
import { escapeHtml } from "./html.ts";

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface ConsoleView {
  readonly rows: readonly ConsoleRow[];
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
}

const T = `${MODULE_ID}.console`;

// The module has no stylesheet.
const COLUMN = "display: flex; flex-direction: column; gap: 0.5em";
const FACTS = "margin: 0.25em 0 0.5em 1.25em; padding: 0";
const CELL = "text-align: left; vertical-align: top; padding: 0.15em 0.5em";

const orderName = (order: string, l: Localize): string =>
  l(`DND5E.FACILITY.Orders.${order}.inf`);

function completeText(
  outcome: Extract<RoomOutcome, { kind: "complete" }>,
  l: Localize,
): string {
  const order = orderName(outcome.order, l);
  const results = [
    ...outcome.items.map((i) =>
      l(`${T}.item`, { quantity: String(i.quantity), name: i.name }),
    ),
    ...(outcome.gold > 0
      ? [`${String(outcome.gold)} ${l(`${MODULE_ID}.coins.gp`)}`]
      : []),
  ];
  const done =
    results.length > 0
      ? l(`${T}.outcome.completeWith`, { order, result: results.join(", ") })
      : l(`${T}.outcome.complete`, { order });
  return outcome.owedGp > 0
    ? `${done} ${l(`${T}.outcome.owed`, { gold: String(outcome.owedGp) })}`
    : done;
}

/** What the next turn does to a room, in words. */
export function outcomeText(outcome: RoomOutcome, l: Localize): string {
  switch (outcome.kind) {
    case "awaiting":
      return l(`${T}.outcome.awaiting`, {
        order: orderName(outcome.order, l),
      });
    case "repair":
      return outcome.paused
        ? l(`${T}.outcome.repairPaused`, {
            order: orderName(outcome.paused, l),
          })
        : l(`${T}.outcome.repair`);
    case "idle":
      return l(`${T}.outcome.${outcome.maintain ? "idleMaintain" : "idle"}`);
    case "progress":
      return l(`${T}.outcome.progress`, {
        order: orderName(outcome.order, l),
        days: String(outcome.daysLeft),
      });
    case "complete":
      return completeText(outcome, l);
  }
}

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

function rowHtml(
  row: ConsoleRow,
  open: boolean,
  which: RowButtons,
  l: Localize,
): string {
  const name = `<strong>${escapeHtml(row.name)}</strong>`;
  const f = row.forecast;
  if (!f) return `<p>${name}: ${escapeHtml(l(`${T}.noBastion`))}</p>`;
  const summary = [
    l(`${T}.turn.${f.mode}`),
    ...(f.presence.away || f.presence.outOfCommission
      ? [l(`${T}.presence.${presenceKey(f.presence)}`)]
      : []),
  ].join(", ");
  const lines = facts(f, l)
    .map((line) => `<li>${escapeHtml(line)}</li>`)
    .join("");
  return [
    `<details data-ib-row="${escapeHtml(row.uuid)}"${open ? " open" : ""}>`,
    `<summary>${name}: ${escapeHtml(summary)}</summary>`,
    `<ul style="${FACTS}">${lines}</ul>`,
    rowButtons(row, which, l),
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
  return [
    `<div class="immersive-bastions-console" style="${COLUMN}">`,
    `<p class="hint">${escapeHtml(l(`${T}.intro`, { days: String(view.days) }))}</p>`,
    `<div style="display: flex; flex-wrap: wrap; gap: 0.5em"><button type="button" data-ib-console="advance"><i class="fa-solid fa-chess-rook" inert></i> ${escapeHtml(l(`${T}.advance`))}</button>${view.run ? `<button type="button" data-ib-console="run"><i class="fa-solid fa-forward" inert></i> ${escapeHtml(l(`${T}.run`))}</button>` : ""}</div>`,
    rows,
    `</div>`,
  ].join("");
}
