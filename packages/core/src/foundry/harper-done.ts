import { MODULE_ID } from "../constants.ts";
import { HARPER } from "../domain/skills.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { tell } from "./benefit-common.ts";
import { plainName } from "./circle.ts";
import type { OutcomeDeps } from "./research-done.ts";
import { leaveTraining } from "./training-done.ts";
import type { FacilityItem } from "./types.ts";
import { takeDeparted } from "./visitors.ts";

/**
 * The Harper Hideout's finished Empower (docs/PLAN-FAERUN-ROOMS.md 3.2),
 * on the active GM's client, in the GM's chunk, in the character's queue:
 * a d2 at the end, as the Grove's. Even, a Harper stayed and trained
 * whoever the owner or a GM ticks, as at a Training Area, with the
 * Harper's own skills; odd, nobody came. An attack while the order ran
 * sent the Harper away: no die, nothing given. Each ends with a card.
 */
const T = `${MODULE_ID}.faerun.card`;
const ROLL = "1d2";

export async function harperDone(
  facility: FacilityItem,
  deps: OutcomeDeps,
): Promise<void> {
  const character = facility.parent;
  const bastion = character && findBastionActor(character, deps.port);
  if (!character || !bastion) return;
  const room = plainName(facility.name);
  const say = (key: string, data: Readonly<Record<string, string>> = {}) =>
    deps.port.localize(`${T}.${key}`, { room, ...data });
  if (await takeDeparted(bastion, facility.id)) {
    await tell(character, facility, say("harperLeft"), deps);
    return;
  }
  const { total } = await deps.port.roll(ROLL);
  const roll = String(total);
  if (total % 2 !== 0) {
    await tell(character, facility, say("harperNone", { roll }), deps);
    return;
  }
  await leaveTraining(
    { character, bastion, facility },
    HARPER,
    say("harperCame", { roll }),
    deps,
  );
}
