import { MODULE_ID } from "../constants.ts";
import { checkCreature, creatureRoom, GROVE } from "../domain/menagerie.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { creatureTraits, housedSizes, recruitCreature } from "./creatures.ts";
import { FLAG } from "./flags.ts";
import { recruitOf } from "./room-store.ts";
import type { FacilityItem } from "./types.ts";

/**
 * The Emerald Enclave Grove's finished recruit order (Heroes of Faerûn,
 * docs/PLAN.md 8.13), on the active GM's client, in the GM's chunk: a d2,
 * and on an even number the creature chosen moves in, as at the
 * Menagerie; on an odd one it declines. A card says which, as the
 * Teleportation Circle's does. A creature that can't come is refused
 * before any roll, by the Menagerie's own completion.
 */

const T = `${MODULE_ID}.grove`;
const ROLL = "1d2";

interface SourceLike {
  readonly type?: unknown;
  readonly name?: unknown;
}

/** The creature's name from its source, when it may come at all. */
async function invited(
  facility: FacilityItem,
  sourceUuid: string,
  deps: CircleDeps,
): Promise<string | undefined> {
  const source = (await deps.port.fromUuid(sourceUuid)) as
    (SourceLike & Parameters<typeof creatureTraits>[0]) | null;
  const refusal = checkCreature(
    creatureTraits(source),
    housedSizes(facility, deps.port),
    creatureRoom(GROVE),
  );
  if (source?.type !== "npc" || (refusal && refusal !== "space"))
    return undefined;
  return typeof source.name === "string" ? source.name : "";
}

export async function groveDone(
  facility: FacilityItem,
  deps: CircleDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const choice = recruitOf(facility, deps.port);
  const name =
    choice?.kind === "creature"
      ? await invited(facility, choice.sourceUuid, deps)
      : undefined;
  // Nothing to invite: the completion says why and clears the choice.
  if (name === undefined) {
    await recruitCreature(character, facility, deps.port);
    return;
  }
  const { total } = await deps.port.roll(ROLL).catch(async (error: unknown) => {
    await facility.unsetFlag(MODULE_ID, FLAG.recruit);
    throw error;
  });
  const accepts = total % 2 === 0;
  if (!accepts) await facility.unsetFlag(MODULE_ID, FLAG.recruit);
  else if ((await recruitCreature(character, facility, deps.port)) !== "joined")
    return;
  const data = {
    room: plainName(facility.name),
    creature: plainName(name),
    roll: String(total),
  };
  const line = deps.port.localize(
    `${T}.${accepts ? "came" : "declined"}`,
    data,
  );
  await deps.port.createChatMessage(
    cardData(character, facility.name, [line], deps, "grove"),
  );
}
