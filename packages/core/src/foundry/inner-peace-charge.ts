import { MODULE_ID } from "../constants.ts";
import { FLAG } from "./flags.ts";
import type { FacilityItem } from "./types.ts";

/**
 * Issuing the Empower order at a Meditation Chamber charges Inner Peace
 * (docs/PLAN.md 8.6, 8.7): keys for the GM's client's order record update.
 */
export function peaceCharge(
  facility: FacilityItem,
  order: string,
): Readonly<Record<string, unknown>> {
  return facility.system.type.subtype === "meditationChamber" &&
    order === "empower"
    ? { [`flags.${MODULE_ID}.${FLAG.innerPeace}`]: true }
    : {};
}
