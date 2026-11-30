import { MODULE_ID } from "../constants.ts";
import { checkCreature, MENAGERIE } from "../domain/menagerie.ts";
import { checkLieutenant, checkSoldiers } from "../domain/war-room.ts";
import type { QueuedRecruit } from "../domain/week-plan.ts";
import { creatureTraits, housedSizes } from "./creatures.ts";
import { FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { withPass } from "./recruit-issue.ts";
import { armyOf } from "./troops.ts";
import type { FacilityItem } from "./types.ts";

/**
 * A run's replay of a Menagerie's or War Room's queued recruit
 * (docs/PLAN.md 8.1), on the active GM's client: the choice kept with
 * the order is checked against the room as it is now, saved in the
 * room's `recruit` flag and issued past the picker once. The GM's
 * recording and completion then treat it as an order the owner issued.
 */

const T = `${MODULE_ID}.plan.recruit`;

/** Why the queued creature can't come now, as a message; none if it can. */
async function creatureRefusal(
  facility: FacilityItem,
  recruit: Extract<QueuedRecruit, { readonly kind: "creature" }>,
  port: FoundryPort,
): Promise<string | undefined> {
  const source = await port.fromUuid(recruit.sourceUuid);
  if (!source) return port.localize(`${T}.gone`, { name: recruit.name });
  const refusal = checkCreature(
    creatureTraits(source),
    housedSizes(facility, port),
  );
  return refusal
    ? port.localize(`${MODULE_ID}.menagerie.refusal.${refusal}`)
    : undefined;
}

/** Why the queued troops can't come now, as a key; none if they can. */
function troopRefusal(
  facility: FacilityItem,
  recruit: QueuedRecruit,
  port: FoundryPort,
): string | undefined {
  const lieutenants = facility.system.hirelings?.value.length ?? 0;
  if (recruit.kind === "lieutenant") return checkLieutenant(lieutenants);
  if (recruit.kind !== "soldiers") return undefined;
  const hasArmy = armyOf(facility, port) !== undefined;
  return checkSoldiers({ lieutenants, hasArmy, ...recruit });
}

/** Why the queued recruit can't be issued now, as a message. */
async function refusalOf(
  facility: FacilityItem,
  recruit: QueuedRecruit | undefined,
  port: FoundryPort,
): Promise<string | undefined> {
  const noChoice = () =>
    port.localize(`${T}.noChoice`, { facility: facility.name });
  const isMenagerie = facility.system.type.subtype === MENAGERIE;
  if (!recruit || isMenagerie !== (recruit.kind === "creature"))
    return noChoice();
  if (recruit.kind === "creature")
    return creatureRefusal(facility, recruit, port);
  const key = troopRefusal(facility, recruit, port);
  return key
    ? port.localize(`${MODULE_ID}.warRoom.refusal.${key}`, {
        facility: facility.name,
      })
    : undefined;
}

/**
 * Issues the queued recruit through `use`, or refuses it with a warning
 * saying why (the run then stops to ask the GM). Falsy when not issued;
 * the saved choice is cleared again.
 */
export async function useRecruit(
  facility: FacilityItem,
  recruit: QueuedRecruit | undefined,
  use: () => Promise<unknown>,
  port: FoundryPort,
): Promise<unknown> {
  const refusal = await refusalOf(facility, recruit, port);
  if (refusal || !recruit) {
    if (refusal) port.notify("warn", refusal);
    return undefined;
  }
  await facility.setFlag(MODULE_ID, FLAG.recruit, recruit);
  const used = await withPass(facility, use);
  if (!used) await facility.unsetFlag(MODULE_ID, FLAG.recruit);
  return used;
}
