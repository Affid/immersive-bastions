import { MODULE_ID } from "../constants.ts";
import { GUILDS, type Guild } from "../domain/guild.ts";
import type { ResearchNote } from "../domain/research.ts";
import type { MeditationCard, ModeCard } from "./room-modes.ts";
import { makesHtml, type RoomMakes } from "./room-makes.ts";
import { meditationHtml, modeHtml } from "./room-modes-view.ts";
import type { StudyCard } from "./museum-card.ts";
import type { CardLine } from "./khorvaire-card.ts";
import { studyHtml } from "./museum-view.ts";
import type { RoomStatus } from "../domain/room-state.ts";
import { statusBadgeHtml } from "./facility-status.ts";
import { escapeHtml, slotsHtml } from "./html.ts";
import { orderCardHtml } from "./order-card-view.ts";
import type { OrderCardState } from "./order-open.ts";

/**
 * The Facilities tab's cards (docs/PLAN.md 8.9), built in code: the
 * facility's picture, name and size, its state as a badge, a progress
 * bar, what the next bastion turn does, a visiting caster, a Guildhall's
 * guild, its hirelings and defenders as filled and empty slots of their
 * places, its orders as the main
 * buttons, and smaller ones for its storage, asking the caster for a
 * spell, for the GM where it is on the map, its presets on each scene and
 * Draw on map, and Delete. The name opens the facility's sheet. Every
 * name is escaped.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface RoomCard {
  readonly id: string;
  readonly name: string;
  /** dnd5e's picture of the facility; empty for none. */
  readonly img?: string;
  /** dnd5e's size key; empty when unknown. */
  readonly size?: string;
  readonly status: RoomStatus;
  /** Held until a GM accepts or resets its order. */
  readonly held?: boolean;
  /** The running order, empty when none. */
  readonly order: string;
  /** What the next turn does, in words. */
  readonly outcome: string;
  /** The order's days done and needed; null without one. */
  readonly progress: { readonly value: number; readonly max: number } | null;
  readonly daysLeft: number;
  readonly hirelings: { readonly count: number; readonly max: number };
  /** Those who defend; creatures kept off defence, when any, apart. */
  readonly defenders: {
    readonly count: number;
    readonly max: number;
    readonly off?: number;
  };
  /** The room's orders, each by its activity. */
  readonly orders: readonly {
    readonly activityId: string;
    readonly order: string;
  }[];
  /** The scenes' regions the room is linked to. */
  readonly regions: readonly {
    readonly uuid: string;
    readonly scene: string;
  }[];
  /** Whether the room has its container in the bastion's storage. */
  readonly storage: boolean;
  /** A visiting caster's days left (Teleportation Circle); absent without one. */
  readonly visitDays?: number;
  /**
   * Asking the caster for a spell: offered, or not while the owner is
   * away; absent for anyone else.
   */
  readonly spell?: "ask" | "away";
  /** A Guildhall's guild, when chosen. */
  readonly guild?: Guild;
  /** Whether this user may choose the Guildhall's guild now. */
  readonly guildPick?: boolean;
  /** The note of the research or noble's Recruit the room runs (8.6). */
  readonly research?: ResearchNote;
  /** A Necropolis's undead coming back: how many, the soonest's days. */
  readonly returns?: {
    readonly count: number;
    readonly days: number;
    /** Whether all come back that day. */
    readonly same: boolean;
  };
  /** The language key of what the room gives on rests (M6 part 3). */
  readonly restNote?: string;
  /** The language key of what the facility is for. */
  readonly about?: string;
  /** The language key of the setting book it comes from (8.13). */
  readonly book?: string;
  /** A Grove's space left, in Large and in Small or Medium (8.13). */
  readonly space?: { readonly large: number; readonly small: number };
  /** The room's mode: trainer, drinks or books (M6 part 2). */
  readonly modes?: ModeCard;
  /** Fortify Self on a Meditation Chamber (M6 part 2). */
  readonly meditation?: MeditationCard;
  /** What a craft or harvest room makes (M6 part 4). */
  readonly makes?: RoomMakes;
  /** The facility's trade, a line each (`trade-text.ts`). */
  readonly trade?: readonly string[];
  /** For the GM: where the facility is on the map, in words. */
  readonly map?: string;
  /** For the GM: whether it can be drawn on the scene being viewed. */
  readonly draw?: boolean;
  /** The order's lock and its Cancel and Change (PLAN-PLAY-FIXES.md 6). */
  readonly orderState?: OrderCardState;
  /** A Museum's study (docs/PLAN-KHORVAIRE-ROOMS.md 4.8). */
  readonly study?: StudyCard;
  /** Lines under the running order: travel, settling (PLAN-KHORVAIRE-ROOMS.md 6.3). */
  readonly stateLines?: readonly CardLine[];
  /** Lines under the room's mode: a held charm, a used favor. */
  readonly modeLines?: readonly CardLine[];
}

export interface RoomsAccess {
  readonly canManage: boolean;
  readonly isGM: boolean;
}

const T = `${MODULE_ID}.bastion.rooms`;
const D = `${MODULE_ID}.draw`;

const SIZES: ReadonlySet<string> = new Set(["cramped", "roomy", "vast"]);

/** The picture as a banner, with the name, which opens the sheet, and size. */
function artHtml(room: RoomCard, l: Localize): string {
  const img = room.img
    ? `<img class="ib-fart-img" src="${escapeHtml(room.img)}" alt="">`
    : "";
  const size =
    room.size && SIZES.has(room.size)
      ? `<small>${escapeHtml(l(`DND5E.FACILITY.Sizes.${room.size}`))}</small>`
      : "";
  const label = escapeHtml(l(`${T}.sheetOf`, { room: room.name }));
  const name = `<button type="button" class="ib-fname" data-ib-room-sheet="${escapeHtml(room.id)}" aria-label="${label}">${escapeHtml(room.name)}</button>`;
  return `<div class="ib-fart">${img}<h3>${name}</h3>${size}</div>`;
}

/** The state as a badge, with the running order or "no order" beside it. */
function stateHtml(room: RoomCard, l: Localize): string {
  const badge = statusBadgeHtml(
    room.status === "awaiting" && room.held ? "held" : room.status,
    l,
  );
  const detail =
    room.status === "working"
      ? l(`${MODULE_ID}.rooms.status.working`, {
          order: l(`DND5E.FACILITY.Orders.${room.order}.present`),
          days: String(room.daysLeft),
        })
      : room.status === "idle"
        ? l(`${T}.noOrder`)
        : "";
  const text = detail
    ? `<span class="ib-muted">${escapeHtml(detail)}</span>`
    : "";
  return `<div class="ib-row">${badge}${text}</div>`;
}

function progressHtml(room: RoomCard, l: Localize): string {
  const { progress } = room;
  if (!progress || progress.max <= 0) return "";
  const done = Math.min(Math.max(progress.value, 0), progress.max);
  const pct = Math.round((done / progress.max) * 100);
  const label = escapeHtml(l(`${T}.progress`, { days: String(room.daysLeft) }));
  const left = l(`${T}.daysOf`, {
    left: String(room.daysLeft),
    max: String(progress.max),
  });
  return `<div><div class="ib-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${String(progress.max)}" aria-valuenow="${String(done)}" aria-label="${label}"><span style="width: ${String(pct)}%"></span></div><span class="ib-muted">${escapeHtml(left)}</span></div>`;
}

/**
 * Hirelings, then defenders, each as slots of their places and in words;
 * creatures kept off defence counted apart.
 */
function staffText(room: RoomCard, l: Localize): string {
  const line = (staff: RoomCard["defenders"], key: string): string => {
    const data = {
      count: String(staff.count),
      max: String(staff.max),
      ...(staff.off ? { off: String(staff.off) } : {}),
    };
    return `<div class="ib-slots">${slotsHtml(staff.count, staff.max)} ${escapeHtml(l(`${T}.${key}`, data))}</div>`;
  };
  const { hirelings, defenders } = room;
  const off = defenders.off ?? 0;
  return [
    hirelings.max > 0 ? line(hirelings, "hirelings") : "",
    defenders.max > 0 || defenders.count + off > 0
      ? line(defenders, off > 0 ? "defendersOff" : "defenders")
      : "",
  ].join("");
}

function visitHtml(room: RoomCard, l: Localize): string {
  if (room.visitDays === undefined) return "";
  const text = l(`${T}.visit`, {
    room: room.name,
    days: String(room.visitDays),
  });
  const away =
    room.spell === "away"
      ? `<p class="ib-muted">${escapeHtml(l(`${T}.askAway`))}</p>`
      : "";
  return `<p>${escapeHtml(text)}</p>${away}`;
}

/** The card's smaller buttons: Storage and the rest. */
const SMALL = " ib-small";

/** A card's button: its text, and a label naming the room for screen readers. */
function button(
  attr: string,
  value: string,
  text: string,
  label: string,
  cls = "",
): string {
  return `<button type="button" class="ib-btn${cls}" data-ib-room-${attr}="${escapeHtml(value)}" aria-label="${escapeHtml(label)}">${escapeHtml(text)}</button>`;
}

/** A Guildhall's guild, and the six to pick from for whoever may choose. */
function guildHtml(room: RoomCard, l: Localize): string {
  const name = (guild: Guild): string => l(`${MODULE_ID}.guild.name.${guild}`);
  const chosen = room.guild
    ? `<p>${escapeHtml(l(`${T}.guild`, { guild: name(room.guild) }))}</p>`
    : "";
  if (!room.guildPick) return chosen;
  const options = GUILDS.map(
    (g) =>
      `<option value="${g}"${g === room.guild ? " selected" : ""}>${escapeHtml(name(g))}</option>`,
  ).join("");
  const label = escapeHtml(l(`${T}.guildOf`, { room: room.name }));
  const choose = button(
    "guild",
    room.id,
    l(`${T}.chooseGuild`),
    l(`${T}.chooseGuildIn`, { room: room.name }),
  );
  // Kept across redraws: the pick waits for the button.
  return `${chosen}<div class="ib-row"><select data-ib-guild-of="${escapeHtml(room.id)}" data-ib-keep aria-label="${label}">${options}</select>${choose}</div>`;
}

/** Delete, as Foundry's trash icon, its name and tooltip (text) naming the room. */
function deleteButton(room: RoomCard, l: Localize): string {
  const name = escapeHtml(l(`${T}.deleteOf`, { room: room.name }));
  return `<button type="button" class="ib-btn ib-icon ib-end" data-ib-room-delete="${escapeHtml(room.id)}" aria-label="${name}" data-tooltip-text="${name}"><i class="fa-solid fa-trash" inert></i></button>`;
}

/** The room's orders, as the card's main buttons. */
function orderButtons(
  room: RoomCard,
  access: RoomsAccess,
  l: Localize,
): readonly string[] {
  if (!access.canManage) return [];
  return room.orders.map((o) => {
    const order = l(`DND5E.FACILITY.Orders.${o.order}.inf`);
    return button(
      "order",
      `${room.id}:${o.activityId}`,
      order,
      l(`${T}.orderIn`, { order, room: room.name }),
      " ib-primary",
    );
  });
}

/** For the GM: the room's presets on each scene, and Draw on map. */
function gmButtons(
  room: RoomCard,
  access: RoomsAccess,
  l: Localize,
): readonly string[] {
  if (!access.isGM) return [];
  const presets = room.regions.map((r) => {
    const text = l(`${T}.presets`, { scene: r.scene });
    return button("presets", r.uuid, text, text, SMALL);
  });
  const draw = room.draw
    ? [
        button(
          "draw",
          room.id,
          l(`${D}.drawOne`),
          l(`${D}.drawOneOf`, { room: room.name }),
          SMALL,
        ),
      ]
    : [];
  return [...presets, ...draw];
}

/**
 * The card's footer, one row: the room's orders first, then Storage, a
 * visiting caster, the GM's presets and Draw on map, smaller, and Delete
 * pushed to the end.
 */
function footerHtml(room: RoomCard, access: RoomsAccess, l: Localize): string {
  const buttons = [
    ...orderButtons(room, access, l),
    ...(room.storage
      ? [
          button(
            "storage",
            room.id,
            l(`${T}.storage`),
            l(`${T}.storageOf`, { room: room.name }),
            SMALL,
          ),
        ]
      : []),
    ...(room.spell === "ask"
      ? [
          button(
            "spell",
            room.id,
            l(`${T}.askSpell`),
            l(`${T}.askSpellIn`, { room: room.name }),
            SMALL,
          ),
        ]
      : []),
    ...gmButtons(room, access, l),
    ...(access.canManage ? [deleteButton(room, l)] : []),
  ];
  return buttons.length > 0
    ? `<footer class="ib-row">${buttons.join("")}</footer>`
    : "";
}

/** What the room's running research looks into; whom, or where, boxed. */
function researchHtml(room: RoomCard, l: Localize): string {
  const note = room.research;
  if (!note) return "";
  if (note.kind === "news")
    return boxHtml(
      l(`${T}.research.news`, { who: note.who, place: note.place }),
    );
  if (note.kind === "watch")
    return boxHtml(l(`${T}.research.watch`, { person: note.person }));
  if (note.kind === "travel")
    return boxHtml(
      l(`${T}.research.travel`, { destination: note.destination }),
    );
  const text =
    note.kind === "lore"
      ? l(`${T}.research.lore`, { topic: note.topic })
      : note.kind === "trinket"
        ? l(`${T}.research.trinket`)
        : note.creature
          ? l(`${T}.research.spiesFor`, { creature: note.creature })
          : l(`${T}.research.spies`);
  return `<p>${escapeHtml(text)}</p>`;
}

const boxHtml = (text: string): string =>
  `<p class="ib-note">${escapeHtml(text)}</p>`;

/** State lines, boxed where they say why something waits. */
const linesHtml = (lines: readonly CardLine[] | undefined): string =>
  (lines ?? [])
    .map((line) =>
      line.box ? boxHtml(line.text) : `<p>${escapeHtml(line.text)}</p>`,
    )
    .join("");

/** A Necropolis's undead coming back, boxed. */
function returnsHtml(room: RoomCard, l: Localize): string {
  const back = room.returns;
  if (!back) return "";
  const data = { count: String(back.count), days: String(back.days) };
  return boxHtml(l(`${T}.returns.${back.same ? "same" : "first"}`, data));
}

/** The Emerald Enclave Grove's space left for creatures. */
function spaceHtml(room: RoomCard, l: Localize): string {
  if (!room.space) return "";
  const data = {
    large: String(room.space.large),
    small: String(room.space.small),
  };
  return `<p>${escapeHtml(l(`${MODULE_ID}.grove.space`, data))}</p>`;
}

function cardHtml(room: RoomCard, access: RoomsAccess, l: Localize): string {
  return [
    `<li class="ib-fcard" data-ib-room-card="${escapeHtml(room.id)}">`,
    artHtml(room, l),
    `<div class="ib-fbody">`,
    room.book
      ? `<p class="ib-row"><span class="ib-chip">${escapeHtml(l(room.book))}</span></p>`
      : "",
    stateHtml(room, l),
    orderCardHtml(room, room.orderState, l),
    progressHtml(room, l),
    room.outcome ? `<p>${escapeHtml(room.outcome)}</p>` : "",
    (room.trade ?? []).map((line) => `<p>${escapeHtml(line)}</p>`).join(""),
    researchHtml(room, l),
    linesHtml(room.stateLines),
    room.about ? `<p class="ib-muted">${escapeHtml(l(room.about))}</p>` : "",
    spaceHtml(room, l),
    room.restNote
      ? `<p class="ib-muted">${escapeHtml(l(room.restNote))}</p>`
      : "",
    modeHtml(room, l),
    linesHtml(room.modeLines),
    makesHtml(room.makes, l),
    meditationHtml(room, l),
    studyHtml(room, l),
    visitHtml(room, l),
    guildHtml(room, l),
    staffText(room, l),
    returnsHtml(room, l),
    room.map ? `<p class="ib-muted">${escapeHtml(room.map)}</p>` : "",
    footerHtml(room, access, l),
    `</div></li>`,
  ].join("");
}

export function roomsHtml(
  rooms: readonly RoomCard[],
  access: RoomsAccess,
  l: Localize,
): string {
  if (rooms.length === 0)
    return `<p class="ib-muted">${escapeHtml(l(`${T}.none`))}</p>`;
  return `<ul class="ib-rooms">${rooms.map((r) => cardHtml(r, access, l)).join("")}</ul>`;
}
