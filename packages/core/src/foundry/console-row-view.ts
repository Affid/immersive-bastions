import { MODULE_ID } from "../constants.ts";
import type { EventKind } from "../domain/events.ts";
import type { BastionForecast, RoomForecast } from "../domain/forecast.ts";
import type { ResearchRequest } from "../domain/research-requests.ts";
import type { Presence } from "../domain/turn-mode.ts";
import {
  ordersBadgeHtml,
  ordersHtml,
  type RowOrders,
} from "./console-orders-view.ts";
import type { ConsoleRow } from "./forecast-read.ts";
import { escapeHtml, goldText } from "./html.ts";
import { outcomeText } from "./outcome-text.ts";
import { researchItemsHtml } from "./research-list.ts";
import type { RoomVisit } from "./room-visits.ts";

/**
 * A character's row on the Turn Console (docs/PLAN.md 8.1): a card
 * whose head shows the portrait, the names and what waits as badges, and
 * which opens to what the end of the bastion turn does.
 */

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
  /** The character's portrait. */
  readonly img?: string | null;
  /** dnd5e's name for the bastion; empty when not given. */
  readonly bastionName?: string;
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
  /** Running orders, open and locked (PLAN-PLAY-FIXES.md 6). */
  readonly orders?: RowOrders;
}

/** Which windows a row's buttons open. */
export interface RowButtons {
  readonly roster: boolean;
  readonly bastion: boolean;
}

const T = `${MODULE_ID}.console`;

const icon = (name: string): string => `<i class="fa-solid ${name}" inert></i>`;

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
            gold: goldText(f.unpaid.totalGp),
          }),
        ]
      : []),
    ...counted(f.locked, "locked", l),
    ...counted(f.undelivered, "undelivered", l),
    ...counted(f.choices, "choices", l),
  ];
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

interface Badge {
  readonly cls: string;
  readonly icon: string;
  readonly text: string;
}

function neglectBadge(f: BastionForecast, l: Localize): Badge[] {
  if (f.abandoned)
    return [
      {
        cls: "ib-st-todo",
        icon: "fa-house-crack",
        text: l(`${T}.badge.abandoned`),
      },
    ];
  if (f.neglect === "none") return [];
  const cls = f.neglect === "warn" ? "ib-st-awaiting" : "ib-st-todo";
  return [
    {
      cls,
      icon: "fa-triangle-exclamation",
      text: l(`${T}.badge.${f.neglect}`),
    },
  ];
}

/** What waits for the GM or the owner, as badges. */
function waitingBadges(
  row: ConsoleViewRow,
  f: BastionForecast,
  l: Localize,
): Badge[] {
  const count = (n: number) => ({ count: String(n) });
  const held = row.held?.length ?? 0;
  const research = row.research?.length ?? 0;
  const owner = f.choices + (row.trainings ?? 0) + (row.restChoices ?? 0);
  const gold = { gold: goldText(f.unpaid.totalGp) };
  return [
    ...(f.unpaid.count > 0
      ? [
          {
            cls: "ib-st-awaiting",
            icon: "fa-coins",
            text: l(`${T}.badge.unpaid`, gold),
          },
        ]
      : []),
    ...(held > 0
      ? [
          {
            cls: "ib-st-held",
            icon: "fa-dice-d20",
            text: l(`${T}.heldCount`, count(held)),
          },
        ]
      : []),
    ...(research > 0
      ? [
          {
            cls: "ib-st-awaiting",
            icon: "fa-book-open",
            text: l(`${T}.badge.gm`, count(research)),
          },
        ]
      : []),
    ...(owner > 0
      ? [
          {
            cls: "ib-st-idle",
            icon: "fa-user-clock",
            text: l(`${T}.badge.owner`, count(owner)),
          },
        ]
      : []),
  ];
}

/** The bastion turn's mode, then only what needs someone. */
function badges(row: ConsoleViewRow, f: BastionForecast, l: Localize): Badge[] {
  const mode = f.mode === "undecided" ? "ib-st-idle" : "ib-st-working";
  const away = f.presence.away || f.presence.outOfCommission;
  return [
    { cls: mode, icon: "fa-hourglass-half", text: l(`${T}.turn.${f.mode}`) },
    ...(away
      ? [
          {
            cls: "ib-st-idle",
            icon: "fa-person-walking-luggage",
            text: l(`${T}.presence.${presenceKey(f.presence)}`),
          },
        ]
      : []),
    ...waitingBadges(row, f, l),
    ...neglectBadge(f, l),
  ];
}

const badgeHtml = (b: Badge): string =>
  `<span class="ib-badge ${b.cls}">${icon(b.icon)} ${escapeHtml(b.text)}</span>`;

function roomRow(room: RoomForecast, l: Localize): string {
  const text = [
    outcomeText(room.outcome, l),
    ...(room.locked ? [l(`${T}.outcome.locked`)] : []),
  ].join(" ");
  return `<tr><td>${escapeHtml(room.name)}</td><td>${escapeHtml(text)}</td></tr>`;
}

function roomsTable(rooms: readonly RoomForecast[], l: Localize): string {
  if (rooms.length === 0) return "";
  return [
    `<table class="ib-table">`,
    `<thead><tr><th scope="col">${escapeHtml(l(`${T}.room`))}</th><th scope="col">${escapeHtml(l(`${T}.next`))}</th></tr></thead>`,
    `<tbody>${rooms.map((r) => roomRow(r, l)).join("")}</tbody>`,
    `</table>`,
  ].join("");
}

function rowButtons(row: ConsoleRow, which: RowButtons, l: Localize): string {
  const uuid = escapeHtml(row.uuid);
  const button = (data: string, name: string, key: string): string =>
    `<button type="button" class="ib-btn" ${data}="${uuid}">${icon(name)} ${escapeHtml(l(`${MODULE_ID}.${key}`))}</button>`;
  const buttons = [
    ...(which.bastion
      ? [button("data-ib-bastion", "fa-chess-rook", "bastion.open")]
      : []),
    ...(which.roster
      ? [button("data-ib-roster", "fa-users", "roster.open")]
      : []),
  ];
  return buttons.length > 0
    ? `<div class="ib-row">${buttons.join("")}</div>`
    : "";
}

const label = (text: string): string =>
  `<h4 class="ib-label">${escapeHtml(text)}</h4>`;

/** "For the GM": the character's waiting research, with its buttons. */
function researchList(
  uuid: string,
  research: readonly ResearchRequest[],
  l: Localize,
): string {
  if (research.length === 0) return "";
  const items = researchItemsHtml(uuid, research, true, l);
  return `${label(l(`${MODULE_ID}.research.panel.gm`))}<ul class="ib-list">${items}</ul>`;
}

function heldButton(id: string, action: string, key: string, l: Localize) {
  const name = action === "apply" ? "fa-check" : "fa-xmark";
  const text = escapeHtml(l(`${MODULE_ID}.events.buttons.${key}`));
  return `<button type="button" class="ib-btn" data-ib-choice="${action}" data-ib-choice-id="${escapeHtml(id)}">${icon(name)} <span>${text}</span></button>`;
}

/** "Events to confirm": each held event with Apply and Dismiss. */
function heldList(held: readonly HeldRow[], l: Localize): string {
  if (held.length === 0) return "";
  const items = held.map((h) => {
    const name = escapeHtml(l(`${MODULE_ID}.events.names.${h.event}`));
    const buttons = `${heldButton(h.id, "apply", "apply", l)}${heldButton(h.id, "decline", "dismiss", l)}`;
    return `<li class="ib-row">${name}<span class="ib-row ib-end" data-ib-choice-box>${buttons}</span></li>`;
  });
  return `${label(l(`${T}.held`))}<ul class="ib-list">${items.join("")}</ul>`;
}

/** The portrait and the names, as the Bastion window's header has them. */
function whoHtml(row: ConsoleViewRow, note: string): string {
  const avatar = row.img
    ? `<img class="ib-avatar" src="${escapeHtml(row.img)}" alt="">`
    : "";
  const sub = note ? ` <span class="ib-muted">${escapeHtml(note)}</span>` : "";
  return `${avatar}<span class="ib-head-main"><span><strong>${escapeHtml(row.name)}</strong>${sub}</span>`;
}

export function rowHtml(
  row: ConsoleViewRow,
  open: boolean,
  which: RowButtons,
  l: Localize,
): string {
  const f = row.forecast;
  if (!f)
    return `<div class="ib-prow"><div class="ib-phead">${whoHtml(row, l(`${T}.noBastion`))}</span></div></div>`;
  const lines = [...facts(f, l), ...visitLines(row, l), ...benefitLines(row, l)]
    .map((line) => `<li>${escapeHtml(line)}</li>`)
    .join("");
  return [
    `<details class="ib-prow" data-ib-row="${escapeHtml(row.uuid)}"${open ? " open" : ""}>`,
    `<summary class="ib-phead">${whoHtml(row, row.bastionName ?? "")}`,
    `<span class="ib-row">${badges(row, f, l).map(badgeHtml).join("")}${ordersBadgeHtml(row.orders, l)}</span></span>`,
    `${icon("fa-chevron-down ib-end ib-chev")}</summary>`,
    `<div class="ib-pbody">`,
    rowButtons(row, which, l),
    `${label(l(`${T}.facts`))}<ul class="ib-facts">${lines}</ul>`,
    researchList(row.uuid, row.research ?? [], l),
    heldList(row.held ?? [], l),
    ordersHtml(row.uuid, row.name, row.orders, l),
    roomsTable(f.rooms, l),
    `</div></details>`,
  ].join("");
}
