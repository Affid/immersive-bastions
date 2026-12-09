import { MODULE_ID } from "../constants.ts";
import {
  favorRefused,
  houseFaction,
  readFavorAt,
  readHouse,
  renownWith,
} from "../domain/dragonmark.ts";
import { DRAGONMARK_OUTPOST } from "../domain/khorvaire-rooms.ts";
import { roomKind } from "../domain/room-kind.ts";
import type { HookBus } from "./completions.ts";
import { flag, FLAG } from "./flags.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { FoundryPort } from "./port.ts";
import { liveRenownOn } from "./renown.ts";
import type { Serializer } from "./serial.ts";
import {
  isFacility,
  itemsOf,
  type ActorDocument,
  type FacilityItem,
  type ItemDocument,
} from "./types.ts";

/**
 * The Dragonmark Outpost in the entry (docs/PLAN-KHORVAIRE-ROOMS.md 4.3):
 * House Favor refused, with dnd5e's Renown on, until the owner's renown
 * with the house rises; a saved house sent to the active GM's client.
 */
export function favorVeto(
  facility: FacilityItem,
  order: string | undefined,
  port: FoundryPort,
  renownOn = liveRenownOn,
): false | undefined {
  if (order !== "empower" || roomKind(facility) !== DRAGONMARK_OUTPOST)
    return undefined;
  const house = readHouse(flag(facility, FLAG.house));
  const at = readFavorAt(flag(facility, FLAG.favorAt));
  const character = facility.parent;
  if (!house || !character || !renownOn()) return undefined;
  const renown = renownWith(itemsOf(character), houseFaction(house));
  if (!favorRefused(at, renown)) return undefined;
  port.notify(
    "warn",
    port.localize(`${MODULE_ID}.dragonmark.favorUsed`, {
      renown: String(at),
      house: port.localize(`${MODULE_ID}.dragonmark.house.${house}`),
    }),
  );
  return false;
}

export interface OutpostWatchDeps {
  readonly hooks: HookBus;
  readonly port: FoundryPort;
  readonly services: LoadServices;
  readonly serial: Serializer;
  readonly recipients: (character: ActorDocument) => readonly string[];
  readonly onError: (error: unknown) => void;
}

interface Changes {
  flags?: Record<string, { house?: unknown } | undefined>;
}

/** A house saved on a facility: the GM's chunk gives its renown once. */
export function installOutpostWatch(deps: OutpostWatchDeps): void {
  deps.hooks.on("updateItem", (item: ItemDocument, changes: unknown) => {
    const house = (changes as Changes | null)?.flags?.[MODULE_ID]?.house;
    const character = item.parent;
    if (!deps.port.isActiveGM() || house === undefined) return;
    if (!isFacility(item) || character?.type !== "character") return;
    deps
      .serial(character.uuid, async () =>
        (await deps.services()).outpostHouse(item, deps),
      )
      .catch(deps.onError);
  });
}
