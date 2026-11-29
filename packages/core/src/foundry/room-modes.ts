import { MODULE_ID } from "../constants.ts";
import {
  BOOKS,
  DRINKS,
  TRAINERS,
  bookSlots,
  canChangeDrinks,
  canSaveBooks,
  drinkSlots,
  readBeneficiary,
  readBooks,
  readDrinks,
  readTrainer,
} from "../domain/modes.ts";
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
import { partyOf } from "./party.ts";
import type { FoundryPort } from "./port.ts";
import { presenceOf } from "./turn-engine.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * The room modes on the Rooms tab (docs/PLAN.md 8.6, M6 parts 2 and 3):
 * the trainer, the drinks on tap, the reference books and the Sanctum's
 * "Rites for", saved on the
 * facility by its owner (the guild's pattern) or a GM. Drinks change once
 * per bastion turn; books are picked once, more as the room grows.
 */
export type ModeKind = "trainer" | "drinks" | "books" | "rites";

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
  const pool = deps.isGM()
    ? deps.port
        .characters()
        .map((c) => ({ uuid: c.uuid, name: c.name }))
        .sort((a, b) => a.name.localeCompare(b.name))
    : partyOf(deps.port);
  const people = pool.some((c) => c.uuid === character.uuid)
    ? pool
    : [...pool, { uuid: character.uuid, name: character.name }];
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

/** The room's mode and whether this user may change it now. */
export function modeCard(
  facility: FacilityItem,
  character: ActorDocument,
  bastion: ActorDocument | undefined,
  deps: ModeDeps,
): ModeCard | undefined {
  const subtype = facility.system.type.subtype;
  const size = facility.system.size ?? "";
  const gm = deps.isGM();
  const manages = gm || deps.canManage(character);
  if (subtype === TRAINING_AREA) {
    const trainer = trainerOf(facility);
    const chosen = trainer ? [trainer] : [];
    return {
      kind: "trainer",
      chosen,
      options: TRAINERS,
      slots: 1,
      canChange: manages,
      fixed: 0,
    };
  }
  if (subtype === SANCTUM) return ritesCard(facility, character, deps, manages);
  if (subtype === PUB) {
    const stored = drinksOf(facility);
    const home = bastion !== undefined && !absent(bastion, deps);
    const pour = gm || (manages && home);
    const canChange =
      manages && canChangeDrinks(stored, turnOf(bastion, deps), gm);
    const chosen = stored?.value ?? [];
    return {
      kind: "drinks",
      chosen,
      options: DRINKS,
      slots: drinkSlots(size),
      canChange,
      fixed: 0,
      pour,
    };
  }
  if (subtype !== ARCHIVE) return undefined;
  const chosen = booksOf(facility);
  const slots = bookSlots(size);
  const canChange = manages && (gm || chosen.length < slots);
  const fixed = gm ? 0 : chosen.length;
  return { kind: "books", chosen, options: BOOKS, slots, canChange, fixed };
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
  const subtype = room.system.type.subtype;
  if (subtype === TRAINING_AREA) {
    const trainer = readTrainer(picked[0]);
    if (trainer) await room.setFlag(MODULE_ID, FLAG.trainer, trainer);
  } else if (subtype === SANCTUM) {
    const named = readBeneficiary(picked[0]);
    if (named) await room.setFlag(MODULE_ID, FLAG.beneficiary, named);
  } else if (subtype === PUB) await saveDrinks(room, picked, character, deps);
  else if (subtype === ARCHIVE) await saveBooks(room, picked, deps);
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
  if (facility.system.type.subtype !== MEDITATION_CHAMBER) return undefined;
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
