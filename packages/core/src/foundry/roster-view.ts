import { MODULE_ID } from "../constants.ts";
import { MENAGERIE } from "../domain/menagerie.ts";
import {
  moveTargets,
  ROOM_LIMIT,
  type MoveTarget,
  type RoomSlots,
} from "../domain/roster.ts";
import { escapeHtml } from "./html.ts";
import type {
  RosterArmy,
  RosterData,
  RosterPerson,
  StaffRefusal,
} from "./roster.ts";

/**
 * The roster window's content, built in code: one section per room, each
 * person with a "Move to" list and a Dismiss button, each Menagerie
 * creature with a shield that says whether it defends. Every name and
 * image path is escaped; no player text goes into a tooltip.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface RosterView {
  readonly data: RosterData;
  /** Why this user can't change anything; undefined when they can. */
  readonly refusal: StaffRefusal | undefined;
  /** The GM also changes an army's headcount. */
  readonly gm?: boolean;
}

const T = `${MODULE_ID}.roster`;

// The module has no stylesheet.
const COLUMN = "display: flex; flex-direction: column; gap: 0.75em";
const SECTION =
  "border: 1px solid var(--color-border, #999); border-radius: 4px; padding: 0.5em";
const LIST =
  "list-style: none; margin: 0.25em 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.25em";
const ROW = "display: flex; align-items: center; gap: 0.5em";
const PORTRAIT = "width: 28px; height: 28px; border: none; object-fit: cover";
const GROW = "flex: 1";
const BUTTON = "flex: 0 0 auto; width: auto";

const unknown = (uuid: string, l: Localize): RosterPerson => ({
  uuid,
  name: l(`${T}.unknown`),
  img: null,
  role: "other",
  status: null,
  own: false,
  defends: true,
});

const who = (data: RosterData, uuid: string, l: Localize): RosterPerson =>
  data.people.get(uuid) ?? unknown(uuid, l);

function portrait(p: RosterPerson): string {
  return p.img
    ? `<img src="${escapeHtml(p.img)}" alt="" style="${PORTRAIT}">`
    : `<i class="fa-solid fa-user" inert style="width: 28px; text-align: center"></i>`;
}

function label(p: RosterPerson, l: Localize, extra = "", note = ""): string {
  const role = l(`${T}.role.${p.role}`);
  const status = p.status ? `, ${l(`${T}.status.${p.status}`)}` : "";
  const more = note ? `, ${note}` : "";
  return `<span style="${GROW}"><strong>${escapeHtml(extra || p.name)}</strong> <span class="hint">${escapeHtml(role + status + more)}</span></span>`;
}

function targetOption(
  target: MoveTarget,
  data: RosterData,
  names: ReadonlyMap<string, string>,
  l: Localize,
): string {
  const room = escapeHtml(names.get(target.roomId) ?? "");
  if (target.kind === "move")
    return `<option value="move:${escapeHtml(target.roomId)}">${room}</option>`;
  const text = l(`${T}.swapOption`, {
    name: who(data, target.uuid, l).name,
    room: names.get(target.roomId) ?? "",
  });
  return `<option value="swap:${escapeHtml(target.roomId)}:${String(target.index)}">${escapeHtml(text)}</option>`;
}

function moveList(
  room: RoomSlots,
  index: number,
  data: RosterData,
  l: Localize,
): string {
  const uuid = room.hirelings[index] ?? "";
  const targets = moveTargets(data.rooms, { roomId: room.id, index, uuid });
  if (targets.length === 0) return "";
  const names = new Map(data.rooms.map((r) => [r.id, r.name]));
  const moves = targets.filter((t) => t.kind === "move");
  const swaps = targets.filter((t) => t.kind === "swap");
  const options = moves.map((t) => targetOption(t, data, names, l)).join("");
  const swapGroup = swaps.length
    ? `<optgroup label="${escapeHtml(l(`${T}.swapWith`))}">${swaps.map((t) => targetOption(t, data, names, l)).join("")}</optgroup>`
    : "";
  return `<select data-ib-move="${escapeHtml(room.id)}:${String(index)}" aria-label="${escapeHtml(l(`${T}.moveTo`))}"><option value="">${escapeHtml(l(`${T}.moveTo`))}</option>${options}${swapGroup}</select>`;
}

const dismissButton = (key: string, text: string): string =>
  `<button type="button" data-ib-dismiss="${escapeHtml(key)}" style="${BUTTON}"><i class="fa-solid fa-user-minus" inert></i> ${escapeHtml(text)}</button>`;

function hirelingRow(
  room: RoomSlots,
  index: number,
  view: RosterView,
  l: Localize,
): string {
  const p = who(view.data, room.hirelings[index] ?? "", l);
  if (view.refusal !== undefined)
    return `<li style="${ROW}">${portrait(p)}${label(p, l)}</li>`;
  const list = moveList(room, index, view.data, l);
  // Only someone with somewhere to go can be dragged.
  const drag = list
    ? ` draggable="true" data-ib-entry="${escapeHtml(room.id)}:${String(index)}"`
    : "";
  const dismiss = dismissButton(
    `${room.id}:hirelings:${String(index)}`,
    l(`${T}.dismiss`),
  );
  return `<li style="${ROW}"${drag}>${portrait(p)}${label(p, l)}${list}${dismiss}</li>`;
}

/**
 * A toggle, pressed while the creature defends: its label names the
 * creature and stays the same, `aria-pressed` carries the state.
 */
function defendButton(key: string, p: RosterPerson, l: Localize): string {
  const text = l(`${T}.defend.label`, { name: p.name });
  const dim = p.defends ? "" : ` style="opacity: 0.4"`;
  return `<button type="button" data-ib-defend="${escapeHtml(key)}" aria-pressed="${String(p.defends)}" aria-label="${escapeHtml(text)}" title="${escapeHtml(l(`${T}.defend.toggle`))}" style="${BUTTON}"><i class="fa-solid fa-shield-halved" inert${dim}></i></button>`;
}

interface DefenderRowParts {
  readonly key: string;
  readonly text: string;
  readonly button: string;
  /** A Menagerie creature: the shield, or only its note when read-only. */
  readonly pet?: "edit" | "read" | undefined;
}

function defenderRow(
  p: RosterPerson,
  row: DefenderRowParts,
  l: Localize,
): string {
  const button = row.button ? dismissButton(row.key, row.button) : "";
  const note = row.pet && !p.defends ? l(`${T}.defend.note`) : "";
  const shield = row.pet === "edit" ? defendButton(row.key, p, l) : "";
  return `<li style="${ROW}">${portrait(p)}${label(p, l, row.text, note)}${shield}${button}</li>`;
}

/** The shared defender once with its count; anyone else one by one. */
function defenderRows(room: RoomSlots, view: RosterView, l: Localize): string {
  const edit = view.refusal === undefined;
  const shown = room.defenders.slice(0, ROOM_LIMIT);
  // One pass over the whole list: how many entries, and the last, per uuid.
  const counts = new Map<string, { count: number; last: number }>();
  room.defenders.forEach((uuid, i) => {
    counts.set(uuid, { count: (counts.get(uuid)?.count ?? 0) + 1, last: i });
  });
  const grouped = (uuid: string): boolean =>
    who(view.data, uuid, l).role === "defender" ||
    (counts.get(uuid)?.count ?? 0) > 1;
  const groups = [...new Set(shown.filter(grouped))].map((uuid) => {
    const p = who(view.data, uuid, l);
    const { count, last } = counts.get(uuid) ?? { count: 0, last: 0 };
    const text = l(`${T}.count`, { name: p.name, count: String(count) });
    const key = `${room.id}:defenders:${String(last)}`;
    return defenderRow(
      p,
      { key, text, button: edit ? l(`${T}.dismissOne`) : "" },
      l,
    );
  });
  const pets = room.subtype === MENAGERIE;
  const petMode = edit ? "edit" : "read";
  const singles = shown.flatMap((uuid, i) => {
    if (grouped(uuid)) return [];
    const p = who(view.data, uuid, l);
    const key = `${room.id}:defenders:${String(i)}`;
    const button = edit ? l(`${T}.dismiss`) : "";
    const pet = pets && p.role === "creature" ? petMode : undefined;
    return [defenderRow(p, { key, text: p.name, button, pet }, l)];
  });
  return [...groups, ...singles].join("");
}

function slotCounts(room: RoomSlots, l: Localize): string {
  const parts = [
    ...(room.hirelingMax > 0 || room.hirelings.length > 0
      ? [
          l(`${T}.hirelings`, {
            count: String(room.hirelings.length),
            max: String(room.hirelingMax),
          }),
        ]
      : []),
    ...(room.defenderMax > 0 || room.defenders.length > 0
      ? [
          l(`${T}.defenders`, {
            count: String(room.defenders.length),
            max: String(room.defenderMax),
          }),
        ]
      : []),
  ];
  const over =
    room.hirelings.length > room.hirelingMax ||
    room.defenders.length > room.defenderMax
      ? ` <strong>${escapeHtml(l(`${T}.over`))}</strong>`
      : "";
  return `<span class="hint">${escapeHtml(parts.join(", "))}</span>${over}`;
}

/** A War Room's army: its headcount, upkeep, and what can be done. */
function armyRow(army: RosterArmy, view: RosterView, l: Localize): string {
  const text = l(`${T}.army`, {
    name: army.name,
    guards: String(army.guards),
    horses: String(army.horses),
    gold: String(army.upkeepGp),
  });
  const guards = view.gm
    ? `<input type="number" data-ib-guards="${escapeHtml(army.roomId)}" min="1" value="${String(army.guards)}" aria-label="${escapeHtml(l(`${T}.guards`))}" style="width: 5em; flex: 0 0 auto">`
    : "";
  const disband =
    view.refusal === undefined
      ? `<button type="button" data-ib-disband="${escapeHtml(army.roomId)}" style="${BUTTON}"><i class="fa-solid fa-flag" inert></i> ${escapeHtml(l(`${T}.disband`))}</button>`
      : "";
  return `<li style="${ROW}"><i class="fa-solid fa-people-group" inert style="width: 28px; text-align: center"></i><span style="${GROW}">${escapeHtml(text)}</span>${guards}${disband}</li>`;
}

function roomSection(room: RoomSlots, view: RosterView, l: Localize): string {
  const hirelings = room.hirelings
    .slice(0, ROOM_LIMIT)
    .map((_u, i) => hirelingRow(room, i, view, l))
    .join("");
  const armies = view.data.armies
    .filter((a) => a.roomId === room.id)
    .map((a) => armyRow(a, view, l))
    .join("");
  const rows = hirelings + defenderRows(room, view, l) + armies;
  return [
    `<section data-ib-room="${escapeHtml(room.id)}" style="${SECTION}">`,
    `<h3 style="margin: 0; display: flex; gap: 0.5em; align-items: baseline">${escapeHtml(room.name)} ${slotCounts(room, l)}</h3>`,
    rows
      ? `<ul style="${LIST}">${rows}</ul>`
      : `<p class="hint" style="margin: 0.25em 0 0">${escapeHtml(l(`${T}.empty`))}</p>`,
    `</section>`,
  ].join("");
}

function unplacedSection(view: RosterView, l: Localize): string {
  if (view.data.unplaced.length === 0) return "";
  const edit = view.refusal === undefined;
  const rows = view.data.unplaced
    .map((uuid, i) => {
      const p = who(view.data, uuid, l);
      const button = edit
        ? `<button type="button" data-ib-unplaced="${String(i)}" style="${BUTTON}"><i class="fa-solid fa-user-minus" inert></i> ${escapeHtml(l(`${T}.dismiss`))}</button>`
        : "";
      return `<li style="${ROW}">${portrait(p)}${label(p, l)}${button}</li>`;
    })
    .join("");
  return `<section style="${SECTION}"><h3 style="margin: 0">${escapeHtml(l(`${T}.unplaced`))}</h3><ul style="${LIST}">${rows}</ul></section>`;
}

/** The roster: every room that houses staff, then staff without a room. */
export function rosterHtml(view: RosterView, l: Localize): string {
  const refusal = view.refusal
    ? `<p class="hint">${escapeHtml(l(`${T}.refusal.${view.refusal}`))}</p>`
    : "";
  const rooms =
    view.data.rooms.length === 0
      ? `<p>${escapeHtml(l(`${T}.noRooms`))}</p>`
      : view.data.rooms.map((r) => roomSection(r, view, l)).join("");
  return `<div class="immersive-bastions-roster" style="${COLUMN}">${refusal}${rooms}${unplacedSection(view, l)}</div>`;
}
