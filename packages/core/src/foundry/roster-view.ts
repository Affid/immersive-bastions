import { MODULE_ID } from "../constants.ts";
import { creatureRoom } from "../domain/menagerie.ts";
import {
  freeHirelingSlots,
  moveTargets,
  ROOM_LIMIT,
  type MoveTarget,
  type RoomSlots,
} from "../domain/roster.ts";
import { guideLinkHtml } from "./guide-link.ts";
import { escapeHtml, goldText } from "./html.ts";
import { freeRooms, placeable } from "./roster-place.ts";
import type {
  RosterArmy,
  RosterData,
  RosterPerson,
  StaffRefusal,
} from "./roster.ts";

/**
 * The Staff tab's content, built in code: one card per room, each
 * person with a "Move to" list and a Dismiss button, each Menagerie
 * creature with a shield that says whether it defends, each free
 * hireling place with Hire and Add an NPC. Every name and image path is
 * escaped; no player text goes into a tooltip.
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
/** No more dots or free places drawn for a room than this. */
const SHOWN_SLOTS = 12;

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

/** A face; never dragged on its own, so a drag from it moves the row. */
function portrait(p: RosterPerson): string {
  return p.img
    ? `<img class="ib-portrait" src="${escapeHtml(p.img)}" alt="" draggable="false">`
    : `<i class="fa-solid fa-user ib-portrait" inert></i>`;
}

function label(p: RosterPerson, l: Localize, extra = "", note = ""): string {
  const role = l(`${T}.role.${p.role}`);
  const status = p.status ? `, ${l(`${T}.status.${p.status}`)}` : "";
  const more = note ? `, ${note}` : "";
  return `<span class="ib-grow"><strong>${escapeHtml(extra || p.name)}</strong> <span class="ib-muted">${escapeHtml(role + status + more)}</span></span>`;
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
  `<button type="button" class="ib-btn" data-ib-dismiss="${escapeHtml(key)}"><i class="fa-solid fa-user-minus" inert></i> ${escapeHtml(text)}</button>`;

function hirelingRow(
  room: RoomSlots,
  index: number,
  view: RosterView,
  l: Localize,
): string {
  const p = who(view.data, room.hirelings[index] ?? "", l);
  if (view.refusal !== undefined)
    return `<li class="ib-person">${portrait(p)}${label(p, l)}</li>`;
  const list = moveList(room, index, view.data, l);
  // Only someone with somewhere to go can be dragged.
  const drag = list
    ? ` draggable="true" data-ib-entry="${escapeHtml(room.id)}:${String(index)}"`
    : "";
  const dismiss = dismissButton(
    `${room.id}:hirelings:${String(index)}`,
    l(`${T}.dismiss`),
  );
  return `<li class="ib-person"${drag}>${portrait(p)}${label(p, l)}${list}${dismiss}</li>`;
}

/**
 * A toggle, pressed while the creature defends: its label names the
 * creature and stays the same, `aria-pressed` carries the state.
 */
function defendButton(key: string, p: RosterPerson, l: Localize): string {
  const text = l(`${T}.defend.label`, { name: p.name });
  return `<button type="button" class="ib-btn" data-ib-defend="${escapeHtml(key)}" aria-pressed="${String(p.defends)}" aria-label="${escapeHtml(text)}" title="${escapeHtml(l(`${T}.defend.toggle`))}"><i class="fa-solid fa-shield-halved" inert></i></button>`;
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
  return `<li class="ib-person">${portrait(p)}${label(p, l, row.text, note)}${shield}${button}</li>`;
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
  const pets = creatureRoom(room.subtype) !== undefined;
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

function freeButton(
  attr: "hire" | "add",
  room: RoomSlots,
  l: Localize,
): string {
  const key = attr === "hire" ? `${T}.hire` : `${T}.add.button`;
  const label = attr === "hire" ? `${T}.hireIn` : `${T}.add.in`;
  const icon = attr === "hire" ? "fa-user-plus" : "fa-address-book";
  return `<button type="button" class="ib-btn" data-ib-${attr}="${escapeHtml(room.id)}" aria-label="${escapeHtml(l(label, { room: room.name }))}"><i class="fa-solid ${icon}" inert></i> ${escapeHtml(l(key))}</button>`;
}

/** The GM staffs the facility at once: a hire for each free place. */
function hireAllButton(room: RoomSlots, l: Localize): string {
  const label = escapeHtml(l(`${T}.hireAllIn`, { room: room.name }));
  return `<p class="ib-row"><button type="button" class="ib-btn" data-ib-staff="${escapeHtml(room.id)}" aria-label="${label}"><i class="fa-solid fa-users" inert></i> ${escapeHtml(l(`${T}.hireAll`))}</button></p>`;
}

/** A free hireling place: Hire, or Add an NPC. */
function freeRow(room: RoomSlots, l: Localize): string {
  return `<li class="ib-person"><i class="fa-solid fa-user-plus ib-portrait" inert></i><span class="ib-grow ib-muted">${escapeHtml(l(`${T}.free`))}</span>${freeButton("hire", room, l)}${freeButton("add", room, l)}</li>`;
}

/** How many free places to draw: none for those who can't fill them. */
const freeShown = (room: RoomSlots, view: RosterView): number =>
  view.refusal === undefined
    ? Math.min(freeHirelingSlots(room), SHOWN_SLOTS)
    : 0;

/** The hireling slots as dots, filled for each one taken. */
function dots(room: RoomSlots): string {
  const shown = Math.min(
    Math.max(room.hirelingMax, room.hirelings.length),
    SHOWN_SLOTS,
  );
  return Array.from(
    { length: shown },
    (_v, i) =>
      `<span class="ib-slot${i < room.hirelings.length ? "" : " ib-empty"}"></span>`,
  ).join("");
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
  return `<span class="ib-slots">${dots(room)}${escapeHtml(parts.join(", "))}${over}</span>`;
}

/** A War Room's army: its headcount, upkeep, and what can be done. */
function armyRow(army: RosterArmy, view: RosterView, l: Localize): string {
  const text = l(`${T}.army`, {
    name: army.name,
    guards: String(army.guards),
    horses: String(army.horses),
    gold: goldText(army.upkeepGp),
  });
  const guards = view.gm
    ? `<input type="number" class="ib-guards" data-ib-guards="${escapeHtml(army.roomId)}" min="1" value="${String(army.guards)}" aria-label="${escapeHtml(l(`${T}.guards`))}">`
    : "";
  const disband =
    view.refusal === undefined
      ? `<button type="button" class="ib-btn" data-ib-disband="${escapeHtml(army.roomId)}"><i class="fa-solid fa-flag" inert></i> ${escapeHtml(l(`${T}.disband`))}</button>`
      : "";
  return `<li class="ib-person"><i class="fa-solid fa-people-group ib-portrait" inert></i><span class="ib-grow">${escapeHtml(text)}</span>${guards}${disband}</li>`;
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
  const free = freeShown(room, view);
  const rows =
    hirelings +
    freeRow(room, l).repeat(free) +
    defenderRows(room, view, l) +
    armies;
  // A drop from the Actors directory or a compendium lands on the card.
  const hint = free
    ? `<p class="ib-muted">${escapeHtml(l(`${T}.add.hint`))}</p>`
    : "";
  const staffAll = free && view.gm ? hireAllButton(room, l) : "";
  return [
    `<section class="ib-card" data-ib-room="${escapeHtml(room.id)}">`,
    `<h3 class="ib-card-title">${escapeHtml(room.name)} ${slotCounts(room, l)}</h3>`,
    rows
      ? `<ul class="ib-people">${rows}</ul>`
      : `<p class="ib-muted">${escapeHtml(l(`${T}.empty`))}</p>`,
    staffAll,
    hint,
    `</section>`,
  ].join("");
}

/** A hireling with no facility: the facilities with a free place. */
function placeList(index: number, data: RosterData, l: Localize): string {
  const rooms = freeRooms(data);
  if (rooms.length === 0) return "";
  const options = rooms
    .map(
      (r) =>
        `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`,
    )
    .join("");
  const text = escapeHtml(l(`${T}.moveTo`));
  return `<select data-ib-place="${String(index)}" aria-label="${text}"><option value="">${text}</option>${options}</select>`;
}

function unplacedRow(
  uuid: string,
  i: number,
  view: RosterView,
  l: Localize,
): string {
  const p = who(view.data, uuid, l);
  if (view.refusal !== undefined)
    return `<li class="ib-person">${portrait(p)}${label(p, l)}</li>`;
  const list = placeable(view.data, uuid) ? placeList(i, view.data, l) : "";
  const drag = list ? ` draggable="true" data-ib-loose="${String(i)}"` : "";
  const button = `<button type="button" class="ib-btn" data-ib-unplaced="${String(i)}"><i class="fa-solid fa-user-minus" inert></i> ${escapeHtml(l(`${T}.dismiss`))}</button>`;
  return `<li class="ib-person"${drag}>${portrait(p)}${label(p, l)}${list}${button}</li>`;
}

function unplacedSection(view: RosterView, l: Localize): string {
  if (view.data.unplaced.length === 0) return "";
  const rows = view.data.unplaced
    .map((uuid, i) => unplacedRow(uuid, i, view, l))
    .join("");
  return `<section class="ib-card"><h3 class="ib-card-title">${escapeHtml(l(`${T}.unplaced`))}</h3><ul class="ib-people">${rows}</ul></section>`;
}

/** The roster: every room that houses staff, then staff without a room. */
export function rosterHtml(view: RosterView, l: Localize): string {
  const refusal = view.refusal
    ? `<p class="ib-muted">${escapeHtml(l(`${T}.refusal.${view.refusal}`))}</p>`
    : "";
  const rooms =
    view.data.rooms.length === 0
      ? `<p>${escapeHtml(l(`${T}.noRooms`))}</p>`
      : view.data.rooms.map((r) => roomSection(r, view, l)).join("");
  // The guide's own title heads the tab, with its "?".
  const help = `<h3 class="ib-card-title">${escapeHtml(l(`${MODULE_ID}.guide.people.title`))} ${guideLinkHtml("people", l)}</h3>`;
  return `<div class="immersive-bastions-roster ib-panel">${help}${refusal}${rooms}${unplacedSection(view, l)}</div>`;
}
