import { MODULE_ID } from "../constants.ts";
import {
  readWeekPlan,
  roomOf,
  storedRoom,
  type WeekPlan,
} from "../domain/week-plan.ts";
import { flag } from "./flags.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { ActorDocument, FlagDocument } from "./types.ts";

/**
 * On a character: per room, the orders queued for "Play through weeks".
 * The owner writes it with no GM online; the GM prices each entry by the
 * rules when a run issues it, so a forged entry gains nothing.
 */
export const WEEK_PLAN_FLAG = "weekPlan";

export type PlanDeps = Pick<TurnDeps, "port" | "serial" | "canManage">;

export type PlanOutcome = "saved" | "forbidden" | "no-bastion";

/** The character's plan, checked; `dropped` counts what couldn't be read. */
export function readPlan(character: FlagDocument): {
  readonly plan: WeekPlan;
  readonly dropped: number;
} {
  return readWeekPlan(flag(character, WEEK_PLAN_FLAG));
}

async function writeRoom(
  character: FlagDocument,
  roomId: string,
  plan: WeekPlan,
): Promise<void> {
  const room = roomOf(plan, roomId);
  const key = `${WEEK_PLAN_FLAG}.${roomId}`;
  if (room.queue.length === 0 && !room.repeat)
    await character.unsetFlag(MODULE_ID, key);
  else await character.setFlag(MODULE_ID, key, storedRoom(room));
}

/**
 * Changes one room's plan, for an owner or a GM. Edits of one bastion
 * run one at a time, each on the saved result of the one before; the
 * room is saved whole, so entries that couldn't be read are dropped.
 */
export async function editPlan(
  character: ActorDocument,
  roomId: string,
  edit: (plan: WeekPlan) => WeekPlan,
  deps: PlanDeps,
): Promise<PlanOutcome> {
  if (!deps.canManage(character)) return "forbidden";
  await deps.serial(`plan:${character.id}`, () =>
    writeRoom(character, roomId, edit(readPlan(character).plan)),
  );
  return "saved";
}

/** A removed facility's queue goes with it. */
export async function forgetRoom(
  character: FlagDocument,
  roomId: string,
): Promise<void> {
  if (readPlan(character).plan[roomId])
    await character.unsetFlag(MODULE_ID, `${WEEK_PLAN_FLAG}.${roomId}`);
}
