import { MODULE_ID } from "../constants.ts";
import { GUILDS, type Guild } from "../domain/guild.ts";
import type { ResearchNote } from "../domain/research.ts";
import type { MeditationCard, ModeCard } from "./room-modes.ts";
import { makesHtml, type RoomMakes } from "./room-makes.ts";
import { meditationHtml, modeHtml } from "./room-modes-view.ts";
import type { RoomStatus } from "../domain/room-state.ts";
import { escapeHtml } from "./html.ts";
import { statusMark } from "./map-overlay.ts";

/**
 * The Rooms tab's cards (docs/PLAN.md 8.9), built in code: each
 * room's state in words with its symbol, a progress bar, what the next
 * turn does, a visiting caster, a Guildhall's guild, its staff, and
 * buttons for its storage, its orders, asking the caster for a spell and,
 * for the GM, its presets on each scene. Every name is escaped.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface RoomCard {
  readonly id: string;
  readonly name: string;
  readonly status: RoomStatus;
  /** The running order, empty when none. */
  readonly order: string;
  /** What the next turn does, in words. */
  readonly outcome: string;
  /** The order's days done and needed; null without one. */
  readonly progress: { readonly value: number; readonly max: number } | null;
  readonly daysLeft: number;
  readonly hirelings: { readonly count: number; readonly max: number };
  readonly defenders: number;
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
  /** The note of the research the room runs (docs/PLAN.md 8.6). */
  readonly research?: ResearchNote;
  /** The language key of what the room gives on rests (M6 part 3). */
  readonly restNote?: string;
  /** The room's mode: trainer, drinks or books (M6 part 2). */
  readonly modes?: ModeCard;
  /** Fortify Self on a Meditation Chamber (M6 part 2). */
  readonly meditation?: MeditationCard;
  /** What a craft or harvest room makes (M6 part 4). */
  readonly makes?: RoomMakes;
}

export interface RoomsAccess {
  readonly canManage: boolean;
  readonly isGM: boolean;
}

const T = `${MODULE_ID}.bastion.rooms`;

function stateText(room: RoomCard, l: Localize): string {
  const what = l(`${MODULE_ID}.rooms.status.${room.status}`, {
    order: room.order ? l(`DND5E.FACILITY.Orders.${room.order}.present`) : "",
    days: String(room.daysLeft),
  });
  return `${statusMark(room.status)} ${what}`;
}

function progressHtml(room: RoomCard, l: Localize): string {
  const { progress } = room;
  if (!progress || progress.max <= 0) return "";
  const done = Math.min(Math.max(progress.value, 0), progress.max);
  const pct = Math.round((done / progress.max) * 100);
  const label = escapeHtml(l(`${T}.progress`, { days: String(room.daysLeft) }));
  return `<div class="ib-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${String(progress.max)}" aria-valuenow="${String(done)}" aria-label="${label}"><span style="width: ${String(pct)}%"></span></div>`;
}

function staffText(room: RoomCard, l: Localize): string {
  const parts = [
    ...(room.hirelings.max > 0
      ? [
          l(`${T}.hirelings`, {
            count: String(room.hirelings.count),
            max: String(room.hirelings.max),
          }),
        ]
      : []),
    ...(room.defenders > 0
      ? [l(`${T}.defenders`, { count: String(room.defenders) })]
      : []),
  ];
  return parts.length > 0
    ? `<p class="ib-muted">${escapeHtml(parts.join("; "))}</p>`
    : "";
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

/** A card's button: its text, and a label naming the room for screen readers. */
function button(
  attr: string,
  value: string,
  text: string,
  label: string,
): string {
  return `<button type="button" data-ib-room-${attr}="${escapeHtml(value)}" aria-label="${escapeHtml(label)}">${escapeHtml(text)}</button>`;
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

function buttonsHtml(room: RoomCard, access: RoomsAccess, l: Localize): string {
  const buttons = [
    ...(room.storage
      ? [
          button(
            "storage",
            room.id,
            l(`${T}.storage`),
            l(`${T}.storageOf`, { room: room.name }),
          ),
        ]
      : []),
    ...(access.canManage
      ? room.orders.map((o) => {
          const order = l(`DND5E.FACILITY.Orders.${o.order}.inf`);
          return button(
            "order",
            `${room.id}:${o.activityId}`,
            order,
            l(`${T}.orderIn`, { order, room: room.name }),
          );
        })
      : []),
    ...(room.spell === "ask"
      ? [
          button(
            "spell",
            room.id,
            l(`${T}.askSpell`),
            l(`${T}.askSpellIn`, { room: room.name }),
          ),
        ]
      : []),
    ...(access.isGM
      ? room.regions.map((r) => {
          const text = l(`${T}.presets`, { scene: r.scene });
          return button("presets", r.uuid, text, text);
        })
      : []),
  ];
  return buttons.length > 0
    ? `<div class="ib-row ib-room-buttons">${buttons.join("")}</div>`
    : "";
}

/** What the room's running research looks into. */
function researchHtml(room: RoomCard, l: Localize): string {
  const note = room.research;
  if (!note) return "";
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

function cardHtml(room: RoomCard, access: RoomsAccess, l: Localize): string {
  return [
    `<li class="ib-section ib-room">`,
    `<h3>${escapeHtml(room.name)}</h3>`,
    `<p>${escapeHtml(stateText(room, l))}</p>`,
    progressHtml(room, l),
    `<p>${escapeHtml(room.outcome)}</p>`,
    researchHtml(room, l),
    room.restNote
      ? `<p class="ib-muted">${escapeHtml(l(room.restNote))}</p>`
      : "",
    modeHtml(room, l),
    makesHtml(room.makes, l),
    meditationHtml(room, l),
    visitHtml(room, l),
    guildHtml(room, l),
    staffText(room, l),
    buttonsHtml(room, access, l),
    `</li>`,
  ].join("");
}

export function roomsHtml(
  rooms: readonly RoomCard[],
  access: RoomsAccess,
  l: Localize,
): string {
  if (rooms.length === 0)
    return `<p class="ib-muted">${escapeHtml(l(`${T}.none`))}</p>`;
  return `<ul class="ib-list ib-rooms">${rooms.map((r) => cardHtml(r, access, l)).join("")}</ul>`;
}
