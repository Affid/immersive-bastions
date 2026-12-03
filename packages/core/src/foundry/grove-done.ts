import { MODULE_ID } from "../constants.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { recruitCreature } from "./creatures.ts";
import { FLAG } from "./flags.ts";
import { recruitOf } from "./room-store.ts";
import type { FacilityItem } from "./types.ts";

/**
 * The Emerald Enclave Grove's finished recruit order (Heroes of Faerûn,
 * docs/PLAN.md 8.13), on the active GM's client, in the GM's chunk: a d2,
 * and on an even number the creature chosen moves in, as at the
 * Menagerie; on an odd one it declines. A card says which, as the
 * Teleportation Circle's does.
 */

const T = `${MODULE_ID}.grove`;
const ROLL = "1d2";

export async function groveDone(
  facility: FacilityItem,
  deps: CircleDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const choice = recruitOf(facility, deps.port);
  // No creature to invite: recruitCreature says so and clears the flag.
  if (choice?.kind !== "creature") {
    await recruitCreature(character, facility, deps.port);
    return;
  }
  const { total } = await deps.port.roll(ROLL);
  const data = {
    room: plainName(facility.name),
    creature: plainName(choice.name),
    roll: String(total),
  };
  const accepts = total % 2 === 0;
  if (!accepts) await facility.unsetFlag(MODULE_ID, FLAG.recruit);
  else if ((await recruitCreature(character, facility, deps.port)) !== "joined")
    return;
  const line = deps.port.localize(
    `${T}.${accepts ? "came" : "declined"}`,
    data,
  );
  await deps.port.createChatMessage(
    cardData(character, facility.name, [line], deps, "grove"),
  );
}
