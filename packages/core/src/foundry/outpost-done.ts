import { MODULE_ID } from "../constants.ts";
import { houseFaction, renownWith } from "../domain/dragonmark.ts";
import { isHouse, type House } from "../domain/dragonmark-marks.ts";
import { DRAGONMARK_OUTPOST } from "../domain/khorvaire-rooms.ts";
import { roomKind } from "../domain/room-kind.ts";
import { tell } from "./benefit-common.ts";
import { flag, FLAG } from "./flags.ts";
import { plainName } from "./html.ts";
import { liveRenownOn } from "./renown.ts";
import { renownItem, type TournamentDeps } from "./tournament-done.ts";
import {
  isFacility,
  itemsOf,
  type ActorDocument,
  type FacilityItem,
} from "./types.ts";

/**
 * The Dragonmark Outpost on the active GM's client, in the GM's chunk
 * (docs/PLAN-KHORVAIRE-ROOMS.md 4.3): +1 renown with the house once one
 * is saved, and House Favor at the Empower's end. With dnd5e's Renown on,
 * the renown is an item and the favor notes the renown it was used at,
 * which the entry's check reads; else the cards say to keep track.
 */
const T = `${MODULE_ID}.dragonmark`;

/** The card's names: the owner, and the house or "their house". */
const names = (
  character: ActorDocument,
  house: string | undefined,
  deps: TournamentDeps,
) => ({
  name: plainName(character.name),
  house: deps.port.localize(house ? `${T}.house.${house}` : `${T}.houseNone`),
});

/** The room's house, when it is one of the 13 (the entry checks less). */
function houseOf(facility: FacilityItem): House | undefined {
  const raw = flag(facility, FLAG.house);
  return isHouse(raw) ? raw : undefined;
}

const renownOn = (deps: TournamentDeps): boolean =>
  (deps.renownOn ?? liveRenownOn)();

/** The house saved on an Outpost: +1 renown with it, the first time. */
export async function outpostHouse(
  facility: FacilityItem,
  deps: TournamentDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character || roomKind(facility) !== DRAGONMARK_OUTPOST) return;
  const house = houseOf(facility);
  if (!house || flag(facility, FLAG.renownGiven) === true) return;
  // The mark first: a failure after it never gives the renown twice.
  await facility.setFlag(MODULE_ID, FLAG.renownGiven, true);
  const data = names(character, house, deps);
  const renown = renownOn(deps);
  if (renown)
    await character.createEmbeddedDocuments("Item", [
      renownItem(
        facility,
        houseFaction(house),
        deps.port.localize(`${T}.renownName`, data),
      ),
    ]);
  const card = `${T}.card.${renown ? "renown" : "renownNote"}`;
  await tell(character, facility, deps.port.localize(card, data), deps);
}

/** At the GM's login: renown still owed for houses saved meanwhile. */
export async function outpostAll(
  characters: readonly ActorDocument[],
  deps: TournamentDeps,
): Promise<void> {
  for (const character of characters)
    for (const item of itemsOf(character))
      if (isFacility(item)) await outpostHouse(item, deps);
}

/** House Favor: one favor; with Renown on, noted at the owner's renown. */
export async function favorDone(
  facility: FacilityItem,
  deps: TournamentDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const house = houseOf(facility);
  const data = names(character, house, deps);
  const lines = [deps.port.localize(`${T}.card.favor`, data)];
  if (house && renownOn(deps)) {
    const renown = renownWith(itemsOf(character), houseFaction(house));
    await facility.setFlag(MODULE_ID, FLAG.favorAt, renown);
    lines.push(
      deps.port.localize(`${T}.card.favorAt`, {
        ...data,
        renown: String(renown),
      }),
    );
  } else lines.push(deps.port.localize(`${T}.card.favorNote`, data));
  await tell(character, facility, lines.join(" "), deps);
}
