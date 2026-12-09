import { MODULE_ID } from "../constants.ts";
import { tell } from "./benefit-common.ts";
import type { CircleDeps } from "./circle.ts";
import { plainName } from "./html.ts";
import { liveRenownOn } from "./renown.ts";
import type { FacilityItem } from "./types.ts";

/**
 * The Order of the Gauntlet Tournament Field's Hold Tournament finished
 * (docs/PLAN.md 8.13), on the active GM's client, in the GM's
 * chunk: the owner's renown with the Order rose by 1. With dnd5e's Renown
 * on, the owner also gets a renown item for the faction; else the card
 * alone says to note it on the character.
 */
export interface TournamentDeps extends CircleDeps {
  /** dnd5e's world setting "Renown"; read live when not given. */
  readonly renownOn?: () => boolean;
}

/** The identifier dnd5e makes of "Order of the Gauntlet". */
export const RENOWN_FACTION = "order-of-the-gauntlet";
const RENOWN_ICON = "systems/dnd5e/icons/svg/items/renown.svg";
/** On a renown item the module gave: the uuid of the room it came from. */
const RENOWN_FLAG = "renown";

export { liveRenownOn };

/** A renown item of +1 with the faction, from the room (the Outpost's too). */
export function renownItem(
  facility: FacilityItem,
  faction: string,
  name: string,
): object {
  return {
    name,
    type: "renown",
    img: RENOWN_ICON,
    system: { modifiers: [{ faction, value: 1 }] },
    flags: { [MODULE_ID]: { [RENOWN_FLAG]: facility.uuid } },
  };
}

export async function tournamentDone(
  facility: FacilityItem,
  deps: TournamentDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const renown = (deps.renownOn ?? liveRenownOn)();
  if (renown)
    await character.createEmbeddedDocuments("Item", [
      renownItem(
        facility,
        RENOWN_FACTION,
        deps.port.localize(`${MODULE_ID}.faerun.renown.name`),
      ),
    ]);
  const key = renown ? "tournament" : "tournamentNote";
  const line = deps.port.localize(`${MODULE_ID}.faerun.card.${key}`, {
    name: plainName(character.name),
    room: plainName(facility.name),
  });
  await tell(character, facility, line, deps);
}
