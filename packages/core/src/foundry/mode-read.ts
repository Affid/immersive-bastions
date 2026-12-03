import {
  readBeneficiary,
  readBooks,
  readDrinks,
  readTrainer,
  type Book,
  type DrinksOnTap,
  type Trainer,
} from "../domain/modes.ts";
import { SANCTUM } from "../domain/rest-rooms.ts";
import { flag, FLAG } from "./flags.ts";
import type { FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * The room modes as stored on a facility (docs/PLAN.md 8.6, M6 part 2),
 * read with limits: the Training Area's trainer, the Pub's drinks on tap,
 * the Archive's books. The owner writes them; the GM's client reads the
 * trainer into the order record when it records an Empower order.
 */
export const TRAINING_AREA = "trainingArea";
export const MEDITATION_CHAMBER = "meditationChamber";

export function trainerOf(facility: FacilityItem): Trainer | undefined {
  return readTrainer(flag(facility, FLAG.trainer));
}

/** The trainer the order record keeps: an Empower at a Training Area. */
export function recordedTrainer(
  facility: FacilityItem,
  order: string,
): Trainer | null {
  return roomKind(facility) === TRAINING_AREA && order === "empower"
    ? (trainerOf(facility) ?? null)
    : null;
}

export function drinksOf(facility: FacilityItem): DrinksOnTap | undefined {
  return readDrinks(flag(facility, FLAG.drinks), facility.system.size ?? "");
}

export function booksOf(facility: FacilityItem): readonly Book[] {
  return readBooks(flag(facility, FLAG.books), facility.system.size ?? "");
}

/** The Sanctum's "Rites for", as its owner left it (M6 part 3). */
export function beneficiaryOf(facility: FacilityItem): string | undefined {
  return readBeneficiary(flag(facility, FLAG.beneficiary));
}

/** The beneficiary the order record keeps: an Empower at a Sanctum. */
export function recordedBeneficiary(
  facility: FacilityItem,
  order: string,
): string | null {
  return roomKind(facility) === SANCTUM && order === "empower"
    ? (beneficiaryOf(facility) ?? null)
    : null;
}
