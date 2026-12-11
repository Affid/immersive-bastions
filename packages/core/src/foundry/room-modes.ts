import { MODULE_ID } from "../constants.ts";
import {
  BOOKS,
  DRINKS,
  GARDEN_TYPES,
  TRAINERS,
  bookSlots,
  canChangeDrinks,
  canPickGarden,
  canSaveBooks,
  canSaveTools,
  drinkSlots,
  gardenSlots,
  readBeneficiary,
  readBooks,
  readDrinks,
  readGardenTypes,
  readTrainer,
  readWorkshopTools,
  toolSlots,
} from "../domain/modes.ts";
import { GARDEN, WORKSHOP } from "../domain/room-crafts.ts";
import { WORKSHOP_TOOLS } from "../domain/tool-crafts.ts";
import { SANCTUM } from "../domain/rest-rooms.ts";
import { ARCHIVE, PUB } from "../domain/research.ts";
import { readMeditation } from "../domain/fortify.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { flag, FLAG } from "./flags.ts";
import type { GmStateStore } from "./gm-state.ts";
import {
  beneficiaryOf,
  booksOf,
  drinksOf,
  MEDITATION_CHAMBER,
  TRAINING_AREA,
  trainerOf,
} from "./mode-read.ts";
import { choosableFor } from "./party.ts";
import type { FoundryPort } from "./port.ts";
import { presenceOf } from "./turn-engine.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";
import {
  canPickPlane,
  MANIFEST_PLANES,
  MUSEUM_ORIGINS,
  readPlane,
} from "../domain/khorvaire-charms.ts";
import {
  DRAGONMARK_OUTPOST,
  MANIFEST_ZONE,
  MUSEUM,
} from "../domain/khorvaire-rooms.ts";
import { canSaveOrigins, originSlots, readOrigins } from "../domain/museum.ts";
import { houseCard, saveHouse } from "./outpost-mode.ts";

/**
 * The room modes on the Rooms tab (docs/PLAN.md 8.6, M6 parts 2 to 4):
 * the trainer, the drinks on tap, the reference books, the Sanctum's
 * "Rites for", the Workshop's tools and the Garden's type, saved on the
 * facility by its owner (the guild's pattern) or a GM. Drinks change once
 * per bastion turn; books and tools are picked once, more as the room
 * grows; a Garden's type is picked once, then changed by its Change order.
 * A Museum's treasures are picked once, a second when Vast
 * (docs/PLAN.md 13, item 346).
 */
export type ModeKind =
  | "trainer"
  | "drinks"
  | "books"
  | "rites"
  | "tools"
  | "garden"
  | "plane"
  | "origins"
  | "house";

export interface ModeCard {
  readonly kind: ModeKind;
  readonly chosen: readonly string[];
  readonly options: readonly string[];
  readonly slots: number;
  /** Whether this user may change it now. */
  readonly canChange: boolean;
  /** Leading slots this user can't change (an owner's books). */
  readonly fixed: number;
  /** A Pub's drinks this user may pour now: an owner at the bastion, a GM. */
  readonly pour?: boolean;
  /** Names for options that aren't modes (the Sanctum's characters). */
  readonly labels?: Readonly<Record<string, string>>;
  /** A one-slot mode's first pick while none is saved (the house). */
  readonly suggested?: string;
}

export interface ModeDeps {
  readonly port: FoundryPort;
  readonly isGM: () => boolean;
  readonly canManage: (character: ActorDocument) => boolean;
  readonly gm: GmStateStore;
  readonly confirm: (title: string, text: string) => Promise<boolean>;
  readonly onError: (error: unknown) => void;
}

const T = `${MODULE_ID}.bastion.rooms.mode`;

/** Away, or out of commission: the owner isn't at the bastion. */
function absent(bastion: ActorDocument, deps: ModeDeps): boolean {
  const presence = presenceOf(bastion, deps);
  return presence.away || presence.outOfCommission;
}

const turnOf = (bastion: ActorDocument | undefined, deps: ModeDeps): number =>
  bastion ? deps.gm.get(bastion.id).turn : 0;

/** The Sanctum's choice: the owner and the party, any character for a GM. */
function ritesCard(
  facility: FacilityItem,
  character: ActorDocument,
  deps: ModeDeps,
  manages: boolean,
): ModeCard {
  const people = choosableFor(character, deps.port, deps.isGM());
  const chosen = beneficiaryOf(facility);
  return {
    kind: "rites",
    chosen: chosen ? [chosen] : [],
    options: people.map((c) => c.uuid),
    slots: 1,
    canChange: manages,
    fixed: 0,
    labels: Object.fromEntries(people.map((c) => [c.uuid, c.name])),
  };
}

/** Who looks at the card: a GM, or someone who manages the character. */
interface Viewer {
  readonly gm: boolean;
  readonly manages: boolean;
}

/** Books, tools and the Garden's type: the owner fills empty slots. */
function pickedOnce(
  kind: ModeKind,
  chosen: readonly string[],
  options: readonly string[],
  slots: number,
  viewer: Viewer,
): ModeCard {
  const { gm, manages } = viewer;
  const canChange = manages && (gm || chosen.length < slots);
  return {
    kind,
    chosen,
    options,
    slots,
    canChange,
    fixed: gm ? 0 : chosen.length,
  };
}

function trainerCard(facility: FacilityItem, viewer: Viewer): ModeCard {
  const trainer = trainerOf(facility);
  return {
    kind: "trainer",
    chosen: trainer ? [trainer] : [],
    options: TRAINERS,
    slots: 1,
    canChange: viewer.manages,
    fixed: 0,
  };
}

function drinksCard(
  facility: FacilityItem,
  bastion: ActorDocument | undefined,
  viewer: Viewer,
  deps: ModeDeps,
): ModeCard {
  const { gm, manages } = viewer;
  const stored = drinksOf(facility);
  const home = bastion !== undefined && !absent(bastion, deps);
  return {
    kind: "drinks",
    chosen: stored?.value ?? [],
    options: DRINKS,
    slots: drinkSlots(facility.system.size ?? ""),
    canChange: manages && canChangeDrinks(stored, turnOf(bastion, deps), gm),
    fixed: 0,
    pour: gm || (manages && home),
  };
}

/** The picked-once modes: the Archive's books, Workshop tools, Garden type. */
function pickedCard(
  facility: FacilityItem,
  viewer: Viewer,
): ModeCard | undefined {
  const subtype = roomKind(facility);
  const size = facility.system.size ?? "";
  if (subtype === ARCHIVE)
    return pickedOnce(
      "books",
      booksOf(facility),
      BOOKS,
      bookSlots(size),
      viewer,
    );
  if (subtype === WORKSHOP) {
    const tools = readWorkshopTools(flag(facility, FLAG.workshopTools), size);
    return pickedOnce("tools", tools, WORKSHOP_TOOLS, toolSlots(size), viewer);
  }
  if (subtype === MUSEUM) {
    const origins = readOrigins(flag(facility, FLAG.origins), size);
    const slots = originSlots(size);
    return pickedOnce("origins", origins, MUSEUM_ORIGINS, slots, viewer);
  }
  if (subtype !== GARDEN) return undefined;
  const types = readGardenTypes(flag(facility, FLAG.gardenTypes), size);
  return pickedOnce("garden", types, GARDEN_TYPES, gardenSlots(size), viewer);
}

/**
 * A Zone to relink after a move (docs/PLAN.md 13, item 347): its
 * plane open to the owner again until the relinking Empower is issued.
 */
function relinking(facility: FacilityItem): boolean {
  const { order, max } = facility.system.progress;
  const running = order !== "" && (max ?? 0) > 0;
  return flag(facility, FLAG.unsettled) === true && !running;
}

/** The Manifest Zone's plane (docs/PLAN.md 13, item 345): picked once, as the books. */
function planeCard(facility: FacilityItem, viewer: Viewer): ModeCard {
  const plane = readPlane(flag(facility, FLAG.plane));
  const open = { ...viewer, gm: viewer.gm || relinking(facility) };
  return pickedOnce("plane", plane ? [plane] : [], MANIFEST_PLANES, 1, open);
}

/** The room's mode and whether this user may change it now. */
export function modeCard(
  facility: FacilityItem,
  character: ActorDocument,
  bastion: ActorDocument | undefined,
  deps: ModeDeps,
): ModeCard | undefined {
  const subtype = roomKind(facility);
  const gm = deps.isGM();
  const viewer = { gm, manages: gm || deps.canManage(character) };
  if (subtype === TRAINING_AREA) return trainerCard(facility, viewer);
  if (subtype === SANCTUM)
    return ritesCard(facility, character, deps, viewer.manages);
  if (subtype === PUB) return drinksCard(facility, bastion, viewer, deps);
  if (subtype === MANIFEST_ZONE) return planeCard(facility, viewer);
  if (subtype === DRAGONMARK_OUTPOST)
    return houseCard(facility, character, gm, viewer.manages);
  return pickedCard(facility, viewer);
}

/** The values of the room's selects, in slot order, empty ones left out. */
function pickedIn(panel: ParentNode, facilityId: string): readonly string[] {
  const selects = [
    ...panel.querySelectorAll<HTMLSelectElement>(
      `select[data-ib-mode-of="${facilityId}"]`,
    ),
  ];
  return selects
    .sort((a, b) => Number(a.dataset.ibModeSlot) - Number(b.dataset.ibModeSlot))
    .map((select) => select.value)
    .filter((value) => value !== "");
}

/** What a select showed when drawn: its saved pick, or none. */
const savedPick = (select: HTMLSelectElement): string =>
  [...select.options].find((o) => o.defaultSelected)?.value ?? "";

/** Each room's Save turns primary once a pick differs from what is saved. */
export function markModeSaves(panel: ParentNode): void {
  for (const button of panel.querySelectorAll<HTMLElement>(
    "[data-ib-room-mode]",
  )) {
    const id = button.dataset.ibRoomMode;
    if (!id) continue;
    const changed = [
      ...panel.querySelectorAll<HTMLSelectElement>(
        `select[data-ib-mode-of="${id}"]`,
      ),
    ].some((select) => select.value !== savedPick(select));
    button.classList.toggle("ib-primary", changed);
  }
}

async function saveDrinks(
  facility: FacilityItem,
  picked: readonly string[],
  character: ActorDocument,
  deps: ModeDeps,
): Promise<void> {
  const turn = turnOf(findBastionActor(character, deps.port), deps);
  if (!canChangeDrinks(drinksOf(facility), turn, deps.isGM())) {
    deps.port.notify("warn", deps.port.localize(`${T}.drinksTurn`));
    return;
  }
  const drinks = readDrinks(
    { value: picked, turn },
    facility.system.size ?? "",
  );
  if (drinks) await facility.setFlag(MODULE_ID, FLAG.drinks, drinks);
}

/** The owner's books once confirmed, as they only add; a GM's at once. */
async function saveBooks(
  facility: FacilityItem,
  picked: readonly string[],
  deps: ModeDeps,
): Promise<void> {
  const size = facility.system.size ?? "";
  const next = readBooks(picked, size);
  const gm = deps.isGM();
  if (!canSaveBooks(booksOf(facility), next, size, gm)) return;
  if (!gm) {
    const l = (key: string): string => deps.port.localize(key);
    const text = deps.port.localize(`${T}.booksConfirm`, {
      books: next.map((b) => l(`${MODULE_ID}.modes.book.${b}`)).join(", "),
    });
    if (!(await deps.confirm(l(`${T}.booksTitle`), text))) return;
    if (!canSaveBooks(booksOf(facility), next, size, gm)) return;
  }
  await facility.setFlag(MODULE_ID, FLAG.books, next);
}

/** The owner confirms a pick that stays; a GM's saves at once. */
async function confirmed(
  kind: "tools" | "garden" | "plane" | "origins",
  names: readonly string[],
  deps: ModeDeps,
): Promise<boolean> {
  if (deps.isGM()) return true;
  const l = (key: string): string => deps.port.localize(key);
  const text = deps.port.localize(`${T}.${kind}Confirm`, {
    names: names.join(", "),
  });
  return deps.confirm(l(`${T}.${kind}Title`), text);
}

async function saveTools(
  facility: FacilityItem,
  picked: readonly string[],
  deps: ModeDeps,
): Promise<void> {
  const size = facility.system.size ?? "";
  const next = readWorkshopTools(picked, size);
  const stored = () =>
    readWorkshopTools(flag(facility, FLAG.workshopTools), size);
  const gm = deps.isGM();
  if (!canSaveTools(stored(), next, size, gm)) return;
  const names = next.map((t) =>
    deps.port.localize(`${MODULE_ID}.crafts.tools.${t}`),
  );
  if (!(await confirmed("tools", names, deps))) return;
  if (!canSaveTools(stored(), next, size, gm)) return;
  await facility.setFlag(MODULE_ID, FLAG.workshopTools, next);
}

async function saveGarden(
  facility: FacilityItem,
  picked: readonly string[],
  deps: ModeDeps,
): Promise<void> {
  const size = facility.system.size ?? "";
  const next = readGardenTypes(picked, size);
  const stored = () => readGardenTypes(flag(facility, FLAG.gardenTypes), size);
  const gm = deps.isGM();
  if (!canPickGarden(stored(), next, size, gm)) return;
  const names = next.map((t) =>
    deps.port.localize(`${MODULE_ID}.modes.garden.${t}`),
  );
  if (!(await confirmed("garden", names, deps))) return;
  if (!canPickGarden(stored(), next, size, gm)) return;
  await facility.setFlag(MODULE_ID, FLAG.gardenTypes, next);
}

/** The owner confirms the plane, which then stays; a GM changes it. */
async function savePlane(
  facility: FacilityItem,
  picked: readonly string[],
  deps: ModeDeps,
): Promise<void> {
  const next = readPlane(picked[0]);
  const allowed = () =>
    canPickPlane(
      readPlane(flag(facility, FLAG.plane)),
      deps.isGM(),
      relinking(facility),
    );
  if (!next || !allowed()) return;
  const name = deps.port.localize(`${MODULE_ID}.zone.plane.${next}`);
  if (!(await confirmed("plane", [name], deps)) || !allowed()) return;
  await facility.setFlag(MODULE_ID, FLAG.plane, next);
}

async function saveOrigins(
  facility: FacilityItem,
  picked: readonly string[],
  deps: ModeDeps,
): Promise<void> {
  const size = facility.system.size ?? "";
  const next = readOrigins(picked, size);
  const stored = () => readOrigins(flag(facility, FLAG.origins), size);
  const gm = deps.isGM();
  if (!canSaveOrigins(stored(), next, size, gm)) return;
  const names = next.map((o) =>
    deps.port.localize(`${MODULE_ID}.museum.origin.${o}`),
  );
  if (!(await confirmed("origins", names, deps))) return;
  if (!canSaveOrigins(stored(), next, size, gm)) return;
  await facility.setFlag(MODULE_ID, FLAG.origins, next);
}

/** Saves the mode picked on a room's card. */
export async function saveMode(
  panel: ParentNode,
  character: ActorDocument,
  roomId: string,
  app: { render(): unknown },
  deps: ModeDeps,
): Promise<void> {
  const facility = character.items.get(roomId);
  if (!isFacility(facility)) return;
  if (!deps.isGM() && !deps.canManage(character)) return;
  const room = facility;
  const picked = pickedIn(panel, room.id);
  const subtype = roomKind(room);
  if (subtype === TRAINING_AREA) {
    const trainer = readTrainer(picked[0]);
    if (trainer) await room.setFlag(MODULE_ID, FLAG.trainer, trainer);
  } else if (subtype === SANCTUM) {
    const named = readBeneficiary(picked[0]);
    if (named) await room.setFlag(MODULE_ID, FLAG.beneficiary, named);
  } else if (subtype === PUB) await saveDrinks(room, picked, character, deps);
  else if (subtype === ARCHIVE) await saveBooks(room, picked, deps);
  else if (subtype === WORKSHOP) await saveTools(room, picked, deps);
  else if (subtype === GARDEN) await saveGarden(room, picked, deps);
  else if (subtype === MANIFEST_ZONE) await savePlane(room, picked, deps);
  else if (subtype === MUSEUM) await saveOrigins(room, picked, deps);
  else if (subtype === DRAGONMARK_OUTPOST) await saveHouse(room, picked, deps);
  await app.render();
}

/** Fortify Self on a Meditation Chamber's card. */
export interface MeditationCard {
  /** Days so far, while it runs in this room. */
  readonly days?: number;
  readonly canStart: boolean;
  readonly canStop: boolean;
}

/**
 * Meditate for an owner at the bastion (or a GM) when none runs; Stop for
 * an owner or a GM while it runs here.
 */
export function meditationCard(
  facility: FacilityItem,
  character: ActorDocument,
  bastion: ActorDocument | undefined,
  deps: ModeDeps,
): MeditationCard | undefined {
  if (roomKind(facility) !== MEDITATION_CHAMBER) return undefined;
  const gm = deps.isGM();
  const manages = gm || deps.canManage(character);
  const running = bastion
    ? readMeditation(flag(bastion, FLAG.meditation))
    : undefined;
  const here = running?.facilityId === facility.id ? running : undefined;
  const home = bastion !== undefined && !absent(bastion, deps);
  return {
    ...(here ? { days: here.days } : {}),
    canStart: !running && (gm || (manages && home)),
    canStop: here !== undefined && manages,
  };
}
