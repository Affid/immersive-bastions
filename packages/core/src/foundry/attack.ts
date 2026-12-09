import { MODULE_ID } from "../constants.ts";
import { TOURNAMENT_FIELD } from "../domain/faerun-rooms.ts";
import { isHelm } from "../domain/khorvaire-rooms.ts";
import { roomKind } from "../domain/room-kind.ts";
import {
  attackDice,
  resolveAttack,
  type AttackDefences,
  type AttackOutcome,
} from "../domain/events.ts";
import {
  defenderSlots,
  pickVictims,
  shutDownOne,
  specialFacilities,
  stockedArmory,
} from "./defenders.ts";
import { FLAG, readGuests } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { lieutenantCount } from "./troops.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { buryAndRecord } from "./undead-return.ts";

const T = `${MODULE_ID}.events.attack`;

async function rollAttack(
  defences: AttackDefences,
  port: FoundryPort,
): Promise<{ readonly rolls: readonly number[]; readonly line: string }> {
  const { count, faces } = attackDice(defences);
  const formula = `${String(count)}d${String(faces)}`;
  const rolls = count > 0 ? (await port.roll(formula)).dice : [];
  const line = port.localize(`${T}.rolled`, {
    dice: formula,
    rolls: rolls.join(", ") || "-",
  });
  return { rolls, line };
}

interface AttackScene {
  readonly facilities: readonly FacilityItem[];
  readonly armory: FacilityItem | undefined;
  readonly bastion: ActorDocument;
}

/**
 * The Tournament Fields whose knight is there to help, each taking a die
 * off an attack as a lieutenant does: the room keeps its hireling and
 * isn't shut (docs/PLAN.md 8.13).
 */
export function knightRooms(
  facilities: readonly FacilityItem[],
): FacilityItem[] {
  return facilities.filter(
    (f) =>
      roomKind(f) === TOURNAMENT_FIELD &&
      !f.system.disabled &&
      (f.system.hirelings?.value.length ?? 0) > 0,
  );
}

/**
 * The knights' card lines, one for each die a knight took off: none once
 * the walls and the lieutenants (`before`) left no die to take.
 */
function knightLines(
  facilities: readonly FacilityItem[],
  before: AttackDefences,
  port: FoundryPort,
): readonly string[] {
  return knightRooms(facilities)
    .slice(0, attackDice(before).count)
    .map((f) => port.localize(`${T}.knight`, { facility: f.name }));
}

/** Applies an attack's losses: defenders, a damaged room, the Armory. */
async function applyLosses(
  scene: AttackScene,
  outcome: AttackOutcome,
  port: FoundryPort,
): Promise<readonly string[]> {
  const guests = readGuests(scene.bastion);
  const slots = defenderSlots(scene.facilities, port);
  // Victims at random: from rooms, then mercenaries.
  const { dead, mercenariesLost } = pickVictims(
    slots,
    guests.mercenaries,
    outcome.deaths,
    port,
  );
  const back = await buryAndRecord(dead, scene.bastion, port);
  if (mercenariesLost > 0)
    await scene.bastion.setFlag(MODULE_ID, FLAG.guests, {
      ...guests,
      mercenaries: guests.mercenaries - mercenariesLost,
    });
  const lines = [
    port.localize(`${T}.deaths`, { count: String(outcome.deaths) }),
    ...back,
  ];
  if (outcome.facilityShutDown) {
    const name = await shutDownOne(scene.facilities, port);
    if (name) lines.push(port.localize(`${T}.shutDown`, { facility: name }));
  }
  if (outcome.armoryExpended && scene.armory) {
    await scene.armory.update({ "system.trade.stock.stocked": false });
    lines.push(port.localize(`${T}.armory`));
  }
  return lines;
}

/**
 * An Attack event: 6d6 (d8s with a stocked Armory), a die fewer for each
 * War Room lieutenant and Tournament Field knight, two for walls unless
 * the bastion travels, a defender lost for each 1, a random special
 * facility shut down when none are left, and the Armory's stock used up.
 * Returns lines for the event card.
 */
export async function applyAttack(
  character: ActorDocument,
  bastion: ActorDocument,
  port: FoundryPort,
  walled = false,
): Promise<readonly string[]> {
  const facilities = specialFacilities(character);
  const guests = readGuests(bastion);
  const armory = stockedArmory(facilities);
  // A bastion that travels has no walls (docs/PLAN-KHORVAIRE-ROOMS.md 5).
  const mobile = facilities.some((f) => isHelm(roomKind(f)));
  const before: AttackDefences = {
    armoryStocked: armory !== undefined,
    wallsComplete: walled && !mobile,
    diceReduction: lieutenantCount(facilities),
    guestMonster: guests.monster,
  };
  const knights = knightLines(facilities, before, port);
  const defences: AttackDefences = {
    ...before,
    diceReduction: before.diceReduction + knights.length,
  };
  const { rolls, line } = await rollAttack(defences, port);
  const defenders = defenderSlots(facilities, port).length + guests.mercenaries;
  const outcome = resolveAttack(defences, rolls, defenders);
  if (outcome.guestMonsterLeaves) {
    await bastion.setFlag(MODULE_ID, FLAG.guests, {
      ...guests,
      monster: false,
    });
    return [...knights, line, port.localize(`${T}.monster`)];
  }
  return [
    ...knights,
    line,
    ...(await applyLosses({ facilities, armory, bastion }, outcome, port)),
  ];
}
