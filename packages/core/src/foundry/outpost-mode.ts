import { MODULE_ID } from "../constants.ts";
import { HOUSES, isHouse, markHouse } from "../domain/dragonmark-marks.ts";
import { flag, FLAG } from "./flags.ts";
import type { ModeCard, ModeDeps } from "./room-modes.ts";
import { itemsOf, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * The Dragonmark Outpost's house on the Rooms tab
 * (docs/PLAN-KHORVAIRE-ROOMS.md 4.3): one of the 13, picked once by the
 * owner after a confirmation, as the Archive's books; a GM changes it.
 * Until then the list starts on the house of the owner's mark, when only
 * one house has it. The active GM's client gives the renown it brings.
 */
const T = `${MODULE_ID}.bastion.rooms.mode`;

export function houseCard(
  facility: FacilityItem,
  character: ActorDocument,
  gm: boolean,
  manages: boolean,
): ModeCard {
  const stored = flag(facility, FLAG.house);
  const house = isHouse(stored) ? stored : undefined;
  const suggested = house ? undefined : markHouse(itemsOf(character));
  return {
    kind: "house",
    chosen: house ? [house] : [],
    options: HOUSES,
    slots: 1,
    canChange: manages && (gm || !house),
    fixed: 0,
    ...(suggested ? { suggested } : {}),
  };
}

/** The owner's pick once confirmed, if none was saved; a GM's at once. */
export async function saveHouse(
  facility: FacilityItem,
  picked: readonly string[],
  deps: ModeDeps,
): Promise<void> {
  const house = picked[0];
  const gm = deps.isGM();
  const saved = () => isHouse(flag(facility, FLAG.house));
  if (!isHouse(house) || (!gm && saved())) return;
  if (!gm) {
    const l = deps.port.localize.bind(deps.port);
    const text = l(`${T}.houseConfirm`, {
      house: l(`${MODULE_ID}.dragonmark.house.${house}`),
    });
    if (!(await deps.confirm(l(`${T}.houseTitle`), text)) || saved()) return;
  }
  await facility.setFlag(MODULE_ID, FLAG.house, house);
}
