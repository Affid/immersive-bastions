import { MODULE_ID } from "../constants.ts";
import { manifestCharm, readPlane } from "../domain/khorvaire-charms.ts";
import { tell } from "./benefit-common.ts";
import type { BookOutcomeDeps } from "./book-outcome-done.ts";
import { readCharmItemsSetting } from "./charm-items-setting.ts";
import { plainName } from "./html.ts";
import { flag, FLAG } from "./flags.ts";
import { giveCharmOnce } from "./rest-items.ts";
import { settledNow } from "./travel-done.ts";
import type { FacilityItem } from "./types.ts";

/**
 * The Manifest Zone's finished Empower (docs/PLAN-KHORVAIRE-ROOMS.md
 * 4.7), on the active GM's client, in the GM's chunk: the owner gains
 * the charm of the Zone's plane, wherever they are, unless they still
 * have it (one instance of a charm at a time). The plane is read now, so
 * a GM's change during the rites counts. A card says what came of it.
 * After a move, the first Empower relinks the Zone and gives no charm
 * (docs/PLAN-KHORVAIRE-ROOMS.md 5).
 */
const T = `${MODULE_ID}.zone.card`;

export async function manifestDone(
  facility: FacilityItem,
  deps: BookOutcomeDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const say = async (key: string, charm = ""): Promise<void> => {
    const line = deps.port.localize(`${T}.${key}`, {
      name: plainName(character.name),
      room: plainName(facility.name),
      charm: plainName(charm),
    });
    await tell(character, facility, line, deps);
  };
  const plane = readPlane(flag(facility, FLAG.plane));
  // After a move, the first Empower relinks: no charm.
  const relinked = plane
    ? settledNow(facility, "linked", deps, {
        plane: deps.port.localize(`${MODULE_ID}.zone.plane.${plane}`),
      })
    : settledNow(facility, "unlinked", deps);
  if (await relinked) return;
  if (!plane) {
    await say("none");
    return;
  }
  const key = manifestCharm(plane);
  const gift = await giveCharmOnce(character, key, facility.id, {
    port: deps.port,
    picks: deps.settings ? readCharmItemsSetting(deps.settings) : {},
  });
  const charm =
    gift.item?.name ??
    deps.port.localize(`${MODULE_ID}.rests.charm.${key}.name`);
  await say(gift.held ? "held" : "gained", charm);
}
