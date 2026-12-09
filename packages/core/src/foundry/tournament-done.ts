import { MODULE_ID } from "../constants.ts";
import { tell } from "./benefit-common.ts";
import type { CircleDeps } from "./circle.ts";
import { plainName } from "./html.ts";
import type { FacilityItem } from "./types.ts";

/**
 * The Order of the Gauntlet Tournament Field's Hold Tournament finished
 * (docs/PLAN-FAERUN-ROOMS.md 3.4), on the active GM's client, in the GM's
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

interface Globals {
  readonly game?: {
    readonly settings?: { get?(scope: string, key: string): unknown };
  };
}

/** dnd5e's Renown setting; off when it can't be read. */
export function liveRenownOn(): boolean {
  try {
    const g = globalThis as Globals;
    return g.game?.settings?.get?.("dnd5e", "renownScore") === true;
  } catch {
    // An older dnd5e without the setting: no renown items.
    return false;
  }
}

function renownItem(facility: FacilityItem, deps: TournamentDeps): object {
  return {
    name: deps.port.localize(`${MODULE_ID}.faerun.renown.name`),
    type: "renown",
    img: RENOWN_ICON,
    system: { modifiers: [{ faction: RENOWN_FACTION, value: 1 }] },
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
      renownItem(facility, deps),
    ]);
  const key = renown ? "tournament" : "tournamentNote";
  const line = deps.port.localize(`${MODULE_ID}.faerun.card.${key}`, {
    name: plainName(character.name),
    room: plainName(facility.name),
  });
  await tell(character, facility, line, deps);
}
