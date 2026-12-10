import { MODULE_ID } from "../constants.ts";
import type { RoomOutcome } from "../domain/forecast.ts";
import type { MagicCategory } from "../domain/caps.ts";
import { GUILDHALL, readGuild } from "../domain/guild.ts";
import {
  modeLines,
  offDefence,
  runningNote,
  stateLines,
  vaultTrade,
} from "./khorvaire-card.ts";
import { roomMakes } from "./room-makes.ts";
import {
  markModeSaves,
  meditationCard,
  modeCard,
  saveMode,
} from "./room-modes.ts";
import { restNoteKey } from "./rest-overview.ts";
import { askStudy, studyField } from "./museum-card.ts";
import { askBenefit, pourDrink } from "./room-pour.ts";
import type { OutcomeAsk } from "./research-ask.ts";
import type { RecruitDialogs } from "./recruit-issue.ts";
import { TELEPORTATION_CIRCLE, type Visit } from "../domain/visit-read.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { createPressKeeper, type PressKeeper } from "./focus-keep.ts";
import { roomsHtml, type RoomCard } from "./bastion-rooms-view.ts";
import type { TabPart } from "./bastion-window.ts";
import type { CategoryItem } from "./categories.ts";
import { askForSpell, type SpellAskDeps } from "./circle-ask.ts";
import { outcomeText } from "./outcome-text.ts";
import { tradeLines } from "./trade-text.ts";
import { aboutKey } from "./facility-about.ts";
import { chooseFacility } from "./facility-choose.ts";
import { readSlotInput } from "./facility-slots-read.ts";
import { slotsLineHtml } from "./facility-slots-view.ts";
import {
  drawLine,
  regionFields,
  wireDraw,
  type DrawDeps,
} from "./room-draw.ts";
import { freeSlots } from "../domain/next-steps.ts";
import { flag, FLAG, readBastionVisits, readPresence } from "./flags.ts";
import { readForecast } from "./forecast-read.ts";
import { orderActivities } from "./facility-orders.ts";
import { holdOf } from "./room-store.ts";
import { wireOrderButtons } from "./order-actions.ts";
import { orderStates } from "./order-open.ts";
import { facilityRoomState } from "./rooms.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { Redraws } from "./turn-panel.ts";
import {
  isFacility,
  type ActorDocument,
  type FacilityItem,
  type ItemDocument,
} from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";
import { bookOf } from "../domain/book-rooms.ts";
import { creatureRoom, spaceLeft } from "../domain/menagerie.ts";
import { readReturns } from "../domain/undead-returns.ts";
import { housedSizes } from "./creatures.ts";
import type { FoundryPort } from "./port.ts";

/**
 * The Bastion window's Facilities tab (docs/PLAN.md 8.9): a card
 * per facility; the week plan has a tab of its own. The GM draws rooms
 * from it (`room-draw.ts`, docs/PLAN-PLAY-FIXES.md 8). Orders go
 * through dnd5e's own use of the facility's activity, as on the sheet; a
 * visiting caster is asked for a spell through `circle-ask.ts`.
 */

export type RoomsDeps = TurnDeps &
  SpellAskDeps & {
    /** The crafting limits' item categories, for queued craft orders. */
    readonly categoryOf: (item: CategoryItem) => MagicCategory | undefined;
    /** The scenes' regions linked to a facility. */
    readonly boundRegions: (
      facilityUuid: string,
    ) => readonly { readonly uuid: string; readonly scene: string }[];
    /** Opens a room's presets for a GM. */
    readonly openPresets?: (regionUuid: string) => unknown;
    /** The player's outcome dialogs (the drinker, the trainees). */
    readonly outcomeAsk?: () => Promise<OutcomeAsk>;
    /** The recruit pickers' dialogs, to queue a creature or troops. */
    readonly recruitDialogs?: RecruitDialogs;
  } & Pick<DrawDeps, "viewedScene" | "drawRooms">;

const T = `${MODULE_ID}.bastion.rooms`;

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

interface Usable {
  use?(): Promise<unknown>;
}

const facilitiesOf = (character: ActorDocument): FacilityItem[] =>
  character.items.filter(isFacility) as FacilityItem[];

function containerOf(
  character: ActorDocument,
  facility: FacilityItem,
  deps: RoomsDeps,
):
  (ItemDocument & { sheet?: { render(force: boolean): unknown } }) | undefined {
  const bastion = findBastionActor(character, deps.port);
  return bastion?.items.find((i) => flag(i, FLAG.facility) === facility.uuid);
}

/**
 * A visiting caster on a Teleportation Circle's card, and who may ask it
 * for a spell: the GM, or the owner while at the bastion.
 */
function visitFields(
  facility: FacilityItem,
  visit: Visit | undefined,
  bastion: ActorDocument | undefined,
  character: ActorDocument,
  deps: RoomsDeps,
): Pick<RoomCard, "visitDays" | "spell"> {
  if (!visit || !bastion) return {};
  const days = { visitDays: visit.daysLeft };
  const circle = roomKind(facility) === TELEPORTATION_CIRCLE;
  if (!circle || !deps.canManage(character)) return days;
  const away = !deps.isGM() && readPresence(bastion).away;
  return { ...days, spell: away ? "away" : "ask" };
}

/**
 * A Guildhall's guild, and whether this user may choose it: the GM at any
 * time, the owner while unset.
 */
function guildFields(
  facility: FacilityItem,
  character: ActorDocument,
  deps: RoomsDeps,
): Pick<RoomCard, "guild" | "guildPick"> {
  if (roomKind(facility) !== GUILDHALL) return {};
  const guild = readGuild(flag(facility, FLAG.guild));
  const guildPick = deps.isGM() || (!guild && deps.canManage(character));
  return { ...(guild ? { guild } : {}), ...(guildPick ? { guildPick } : {}) };
}

function modeField(
  facility: FacilityItem,
  character: ActorDocument,
  bastion: ActorDocument | undefined,
  deps: RoomsDeps,
): Pick<RoomCard, "modes" | "meditation"> {
  const modes = modeCard(facility, character, bastion, deps);
  const meditation = meditationCard(facility, character, bastion, deps);
  return {
    ...(modes ? { modes } : {}),
    ...(meditation ? { meditation } : {}),
  };
}

function makesField(
  facility: FacilityItem,
  deps: RoomsDeps,
): Pick<RoomCard, "makes"> {
  const makes = roomMakes(facility, deps.port);
  return makes ? { makes } : {};
}

/**
 * What the end of the bastion turn does, for the card; nothing for a
 * basic facility at rest, whose badge already says it.
 */
function cardOutcome(outcome: RoomOutcome, l: Localize): string {
  if (outcome.kind === "idle" && !outcome.maintain) return "";
  return outcomeText(outcome, l);
}

function aboutField(facility: FacilityItem): Pick<RoomCard, "about"> {
  const about = aboutKey(facility.system.type.value, roomKind(facility));
  return about ? { about } : {};
}

/** A setting book room's book; a Grove's space left (8.13). */
function bookFields(
  facility: FacilityItem,
  port: FoundryPort,
): Pick<RoomCard, "book" | "space"> {
  const kind = roomKind(facility);
  const book = bookOf(kind);
  if (!book) return {};
  // The Construct Forge has no space limit.
  const creatures = creatureRoom(kind);
  const room = creatures?.listed ? undefined : creatures;
  const left = room ? spaceLeft(housedSizes(facility, port), room) : 0;
  return {
    book: `${MODULE_ID}.books.${book}`,
    ...(room
      ? {
          space: {
            large: Math.floor(left / room.large),
            small: Math.floor(left / (room.units.med ?? 1)),
          },
        }
      : {}),
  };
}

function tradeField(
  facility: FacilityItem,
  l: Localize,
): Pick<RoomCard, "trade"> {
  const trade = vaultTrade(facility, l) ?? tradeLines(facility.system, l);
  return trade.length > 0 ? { trade } : {};
}

function restNoteField(subtype: string): Pick<RoomCard, "restNote"> {
  const restNote = restNoteKey(subtype);
  return restNote ? { restNote } : {};
}

/**
 * The note of the running research, noble's Recruit (docs/PLAN.md 8.13)
 * or helm's Travel (docs/PLAN-KHORVAIRE-ROOMS.md 5): as recorded, else
 * the room's own.
 */
function researchField(
  facility: FacilityItem,
  bastion: ActorDocument | undefined,
): Pick<RoomCard, "research"> {
  const note = runningNote(facility, bastion);
  return note ? { research: note } : {};
}

/**
 * The Forge of the Artificer rooms' state lines
 * (docs/PLAN-KHORVAIRE-ROOMS.md 6.3): under the running order, and under
 * the room's mode.
 */
function linesField(
  facility: FacilityItem,
  character: ActorDocument,
  bastion: ActorDocument | undefined,
  deps: RoomsDeps,
  l: Localize,
): Pick<RoomCard, "stateLines" | "modeLines"> {
  const state = stateLines(facility, character, bastion, l);
  const mode = modeLines(facility, character, deps, l);
  return {
    ...(state.length > 0 ? { stateLines: state } : {}),
    ...(mode.length > 0 ? { modeLines: mode } : {}),
  };
}

/** A Necropolis's undead coming back: how many, and the soonest's days. */
function returnsField(
  facility: FacilityItem,
  bastion: ActorDocument | undefined,
): Pick<RoomCard, "returns"> {
  const days = bastion
    ? readReturns(flag(bastion, FLAG.undeadReturns))[facility.id]
    : undefined;
  if (!days?.length) return {};
  const soonest = Math.min(...days);
  const same = days.every((d) => d === soonest);
  return { returns: { count: days.length, days: soonest, same } };
}

/**
 * Hirelings and defenders, each taken of its places; creatures kept off
 * defence apart from those who defend.
 */
function slotFields(
  facility: FacilityItem,
  port: FoundryPort,
): Pick<RoomCard, "hirelings" | "defenders"> {
  const { hirelings, defenders } = facility.system;
  const off = offDefence(facility, port);
  return {
    hirelings: {
      count: hirelings?.value.length ?? 0,
      max: hirelings?.max ?? 0,
    },
    defenders: {
      count: (defenders?.value.length ?? 0) - off,
      max: defenders?.max ?? 0,
      ...(off > 0 ? { off } : {}),
    },
  };
}

function readCards(
  character: ActorDocument,
  deps: RoomsDeps,
  l: Localize,
): readonly RoomCard[] {
  const forecast = readForecast(character, deps);
  const bastion = findBastionActor(character, deps.port);
  const visits = bastion ? readBastionVisits(bastion) : {};
  const orders = orderStates(character, bastion, deps);
  return facilitiesOf(character).map((facility) => {
    const orderState = orders.get(facility.id);
    const state = facilityRoomState(facility, deps.port);
    const { progress } = facility.system;
    const room = forecast?.rooms.find((r) => r.id === facility.id);
    const size = (facility.system as { size?: unknown }).size;
    const held = holdOf(bastion, facility.id) !== undefined;
    return {
      id: facility.id,
      name: facility.name,
      img: (facility as { img?: string | null }).img ?? "",
      size: typeof size === "string" ? size : "",
      status: state.status,
      ...(held ? { held } : {}),
      order: state.order,
      outcome: room ? cardOutcome(room.outcome, l) : "",
      progress: state.order
        ? { value: progress.value, max: progress.max ?? 0 }
        : null,
      daysLeft: state.daysLeft,
      ...slotFields(facility, deps.port),
      orders: orderActivities(facility),
      ...regionFields(facility, deps, l),
      storage: containerOf(character, facility, deps) !== undefined,
      ...visitFields(facility, visits[facility.id], bastion, character, deps),
      ...guildFields(facility, character, deps),
      ...researchField(facility, bastion),
      ...linesField(facility, character, bastion, deps, l),
      ...returnsField(facility, bastion),
      ...tradeField(facility, l),
      ...aboutField(facility),
      ...bookFields(facility, deps.port),
      ...restNoteField(roomKind(facility)),
      ...modeField(facility, character, bastion, deps),
      ...makesField(facility, deps),
      ...(orderState ? { orderState } : {}),
      ...studyField(facility, character, bastion, deps),
    };
  });
}

async function issue(
  character: ActorDocument,
  key: string,
  app: Redraws,
): Promise<void> {
  const [roomId, activityId] = key.split(":");
  const facility = character.items.get(roomId ?? "");
  if (!isFacility(facility) || !activityId) return;
  const activities = (
    facility.system as { activities?: { get(id: string): Usable | undefined } }
  ).activities;
  const activity = activities?.get(activityId);
  if (!activity?.use) return;
  await activity.use();
  await app.render();
}

interface Deletable {
  deleteDialog?(): Promise<unknown>;
}

/** The facility's own sheet, from its name on the card. */
function openSheet(character: ActorDocument, roomId: string): void {
  const facility = character.items.get(roomId) as
    { sheet?: { render(force: boolean): unknown } } | undefined;
  facility?.sheet?.render(true);
}

/**
 * Deletes a facility after dnd5e's own confirmation, as its item menu on
 * the sheet did; the module's `deleteItem` hook then lets its staff go.
 */
async function deleteFacility(
  character: ActorDocument,
  roomId: string,
  deps: RoomsDeps,
): Promise<void> {
  if (!deps.canManage(character)) return;
  const facility = character.items.get(roomId) as Deletable | undefined;
  await facility?.deleteDialog?.();
}

function openStorage(
  character: ActorDocument,
  roomId: string,
  deps: RoomsDeps,
) {
  const facility = character.items.get(roomId);
  if (!isFacility(facility)) return;
  containerOf(character, facility, deps)?.sheet?.render(true);
}

/**
 * The guild picked on a Guildhall's card, saved on the facility: by the
 * GM at once, by the owner once confirmed and only while unset.
 */
async function chooseGuild(
  panel: Element,
  character: ActorDocument,
  roomId: string,
  app: Redraws,
  deps: RoomsDeps,
): Promise<void> {
  const facility = character.items.get(roomId);
  if (!isFacility(facility)) return;
  const select = panel.querySelector<HTMLSelectElement>(
    `select[data-ib-guild-of="${facility.id}"]`,
  );
  const guild = readGuild(select?.value);
  if (!guild) return;
  const unset = (): boolean => !readGuild(flag(facility, FLAG.guild));
  if (!deps.isGM()) {
    if (!unset()) return;
    const l: Localize = (key, data) => deps.port.localize(key, data);
    const text = l(`${T}.guildConfirm`, {
      guild: l(`${MODULE_ID}.guild.name.${guild}`),
      room: facility.name,
    });
    if (!(await deps.confirm(l(`${T}.guildTitle`), text))) return;
    // Chosen elsewhere while the dialog was open: that guild stands.
    if (!unset()) return;
  }
  await facility.setFlag(MODULE_ID, FLAG.guild, guild);
  await app.render();
}

/** dnd5e's slots for the character's facilities, as its tab counts them. */
function slotsOf(character: ActorDocument): ReturnType<typeof freeSlots> {
  const { level, chosen, advancement } = readSlotInput(character);
  return freeSlots(advancement ?? {}, level, chosen);
}

/** A facility chosen with dnd5e's own picker, by those who manage it. */
function choose(
  character: ActorDocument,
  kind: string,
  event: Event,
  deps: RoomsDeps,
): void {
  if (!deps.canManage(character)) return;
  if (kind !== "basic" && kind !== "special") return;
  chooseFacility(character, kind, event, deps.onError);
}

type CardData = Readonly<Record<string, string | undefined>>;

/**
 * The work of a card's button that waits on a dialog or a request, if it
 * is one: its button stays off until it is done (docs/PLAN-LAYOUT.md A1).
 */
function cardWork(
  panel: Element,
  data: CardData,
  app: Redraws,
  character: ActorDocument,
  deps: RoomsDeps,
): (() => Promise<unknown>) | undefined {
  const { ibRoomDelete: del, ibRoomOrder: order, ibRoomSpell: spell } = data;
  const { ibRoomGuild: guild, ibRoomMode: mode, ibRoomPour: pour } = data;
  const { ibRoomMeditate: meditate, ibRoomStop: stop } = data;
  const { ibRoomStudy: study } = data;
  if (del) return () => deleteFacility(character, del, deps);
  if (order) return () => issue(character, order, app);
  if (spell) return () => askForSpell(character, spell, app, deps);
  if (guild) return () => chooseGuild(panel, character, guild, app, deps);
  if (mode) return () => saveMode(panel, character, mode, app, deps);
  if (meditate || stop) {
    const how = meditate ? "meditate" : "stop";
    return () => askBenefit(character, meditate ?? stop ?? "", how, deps);
  }
  if (pour) return () => pourDrink(character, pour, data.ibDrink ?? "", deps);
  if (study) return () => askStudy(character, study, data.ibOrigin, deps);
  return undefined;
}

const CARD_BUTTONS =
  "[data-ib-room-choose], [data-ib-room-sheet], [data-ib-room-delete], [data-ib-room-storage], [data-ib-room-order], [data-ib-room-presets], [data-ib-room-spell], [data-ib-room-guild], [data-ib-room-mode], [data-ib-room-pour], [data-ib-room-meditate], [data-ib-room-stop], [data-ib-room-study]";

/** Each window's card buttons whose work runs: off in its redraws. */
const keepers = new WeakMap<Redraws, PressKeeper>();

function keeperOf(app: Redraws): PressKeeper {
  const kept = keepers.get(app) ?? createPressKeeper();
  keepers.set(app, kept);
  return kept;
}

/** One click handler for the room cards' buttons. */
function wireCards(
  panel: Element,
  app: Redraws,
  character: ActorDocument,
  deps: RoomsDeps,
): void {
  const pressed = keeperOf(app);
  pressed.keep(panel.querySelectorAll<HTMLButtonElement>(CARD_BUTTONS));
  panel.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>(
      CARD_BUTTONS,
    );
    if (!button) return;
    const data = button.dataset;
    const work = cardWork(panel, data, app, character, deps);
    if (work) pressed.press(button, work).catch(deps.onError);
    else if (data.ibRoomChoose)
      choose(character, data.ibRoomChoose, event, deps);
    else if (data.ibRoomSheet) openSheet(character, data.ibRoomSheet);
    else if (data.ibRoomStorage)
      openStorage(character, data.ibRoomStorage, deps);
    else if (data.ibRoomPresets) deps.openPresets?.(data.ibRoomPresets);
  });
}

export const roomsPart: TabPart<RoomsDeps> = {
  tab: "facilities",
  html: (character, deps, l) => {
    const canManage = deps.canManage(character);
    return (
      slotsLineHtml(
        slotsOf(character),
        canManage,
        l,
        drawLine(character, deps, l),
      ) +
      roomsHtml(
        readCards(character, deps, l),
        { canManage, isGM: deps.isGM() },
        l,
      )
    );
  },
  wire: (panel, app, character, deps) => {
    wireCards(panel, app, character, deps);
    wireDraw(panel, character, deps, app);
    // Drawn with the picks kept over a redraw, then on each change.
    markModeSaves(panel);
    panel.addEventListener("change", (event) => {
      const target = event.target as Element | null;
      if (target?.matches("select[data-ib-mode-of]")) markModeSaves(panel);
    });
    wireOrderButtons(panel, app, character, deps);
  },
};
