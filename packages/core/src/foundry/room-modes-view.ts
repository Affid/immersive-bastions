import { MODULE_ID } from "../constants.ts";
import { escapeHtml } from "./html.ts";
import type { MeditationCard, ModeCard, ModeKind } from "./room-modes.ts";

/** A room mode on the Rooms tab's card (docs/PLAN.md 8.6, M6 part 2). */
type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.bastion.rooms.mode`;

const NAMES: Readonly<Record<ModeKind, string>> = {
  trainer: `${MODULE_ID}.modes.trainer`,
  drinks: `${MODULE_ID}.modes.drink`,
  books: `${MODULE_ID}.modes.book`,
  rites: `${MODULE_ID}.modes.rites`,
  tools: `${MODULE_ID}.crafts.tools`,
  garden: `${MODULE_ID}.modes.garden`,
  plane: `${MODULE_ID}.zone.plane`,
  origins: `${MODULE_ID}.museum.origin`,
  house: `${MODULE_ID}.dragonmark.house`,
};

/** A line under the picks: what stays, and how it changes. */
function hintHtml(modes: ModeCard, l: Localize): string {
  const kinds: readonly ModeKind[] = [
    "books",
    "tools",
    "garden",
    "plane",
    "origins",
    "house",
  ];
  if (!kinds.includes(modes.kind) || modes.chosen.length === 0) return "";
  return `<p class="ib-muted">${escapeHtml(l(`${T}.${modes.kind}Hint`))}</p>`;
}

/** An option's name: its label when it has one, else the mode's name. */
const optionName = (modes: ModeCard, value: string, l: Localize): string =>
  modes.labels && Object.hasOwn(modes.labels, value)
    ? (modes.labels[value] ?? value)
    : l(`${NAMES[modes.kind]}.${value}`);

function chosenText(modes: ModeCard, l: Localize): string {
  const names = modes.chosen.map((c) => optionName(modes, c, l));
  if (names.length === 0) return l(`${T}.${modes.kind}None`);
  return l(`${T}.${modes.kind}`, { names: names.join(", ") });
}

function selectHtml(
  room: { readonly id: string; readonly name: string },
  modes: ModeCard,
  slot: number,
  l: Localize,
): string {
  const current = modes.chosen[slot] ?? modes.suggested ?? "";
  const options = [
    `<option value="">${escapeHtml(l(`${T}.pick`))}</option>`,
    ...modes.options.map(
      (o) =>
        `<option value="${escapeHtml(o)}"${o === current ? " selected" : ""}>${escapeHtml(optionName(modes, o, l))}</option>`,
    ),
  ].join("");
  const label = escapeHtml(l(`${T}.label.${modes.kind}`, { room: room.name }));
  const disabled = slot < modes.fixed ? " disabled" : "";
  return `<select data-ib-mode-of="${escapeHtml(room.id)}" data-ib-mode-slot="${String(slot)}"${disabled} data-ib-keep aria-label="${label}">${options}</select>`;
}

/** A Pour button for each drink on tap, for whoever may pour now. */
function pourHtml(id: string, modes: ModeCard, l: Localize): string {
  if (modes.kind !== "drinks" || !modes.pour || modes.chosen.length === 0)
    return "";
  const buttons = modes.chosen.map((drink) => {
    const name = l(`${NAMES.drinks}.${drink}`);
    return `<button type="button" class="ib-btn" data-ib-room-pour="${escapeHtml(id)}" data-ib-drink="${drink}">${escapeHtml(l(`${T}.pour`, { drink: name }))}</button>`;
  });
  return `<div class="ib-row">${buttons.join("")}</div>`;
}

export function modeHtml(
  room: {
    readonly id: string;
    readonly name: string;
    readonly modes?: ModeCard;
  },
  l: Localize,
): string {
  const { modes } = room;
  if (!modes) return "";
  const chosen = `<p>${escapeHtml(chosenText(modes, l))}</p>${hintHtml(modes, l)}${pourHtml(room.id, modes, l)}`;
  if (!modes.canChange) return chosen;
  const selects = Array.from({ length: modes.slots }, (_, slot) =>
    selectHtml(room, modes, slot, l),
  ).join("");
  // Plain until a pick differs from what is saved (markModeSaves).
  const save = `<button type="button" class="ib-btn" data-ib-room-mode="${escapeHtml(room.id)}">${escapeHtml(l(`${T}.save`))}</button>`;
  return `${chosen}<div class="ib-row">${selects}${save}</div>`;
}

/** Fortify Self's days and its Meditate or Stop button. */
export function meditationHtml(
  room: {
    readonly id: string;
    readonly name: string;
    readonly meditation?: MeditationCard;
  },
  l: Localize,
): string {
  const { meditation } = room;
  if (!meditation) return "";
  const id = escapeHtml(room.id);
  const days =
    meditation.days === undefined
      ? ""
      : `<p>${escapeHtml(l(`${T}.meditating`, { days: String(meditation.days) }))}</p>`;
  const start = meditation.canStart
    ? `<button type="button" class="ib-btn" data-ib-room-meditate="${id}">${escapeHtml(l(`${T}.meditate`))}</button>`
    : "";
  const stop = meditation.canStop
    ? `<button type="button" class="ib-btn" data-ib-room-stop="${id}">${escapeHtml(l(`${T}.stop`))}</button>`
    : "";
  const buttons =
    start || stop ? `<div class="ib-row">${start}${stop}</div>` : "";
  return `${days}${buttons}`;
}
