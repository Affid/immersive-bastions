import { MODULE_ID } from "../constants.ts";
import {
  readWeekPlan,
  roomOf,
  storedRoom,
  type WeekPlan,
} from "../domain/week-plan.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { flag } from "./flags.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { ActorDocument, FlagDocument } from "./types.ts";

/** On a bastion actor: per room, the orders queued for "Play through weeks". */
export const WEEK_PLAN_FLAG = "weekPlan";

export type PlanDeps = Pick<TurnDeps, "port" | "serial" | "canManage">;

export type PlanOutcome = "saved" | "forbidden" | "no-bastion";

/** The bastion's plan, checked; `dropped` counts what couldn't be read. */
export function readPlan(bastion: FlagDocument): {
  readonly plan: WeekPlan;
  readonly dropped: number;
} {
  return readWeekPlan(flag(bastion, WEEK_PLAN_FLAG));
}

async function writeRoom(
  bastion: FlagDocument,
  roomId: string,
  plan: WeekPlan,
): Promise<void> {
  const room = roomOf(plan, roomId);
  const key = `${WEEK_PLAN_FLAG}.${roomId}`;
  if (room.queue.length === 0 && !room.repeat)
    await bastion.unsetFlag(MODULE_ID, key);
  else await bastion.setFlag(MODULE_ID, key, storedRoom(room));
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
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return "no-bastion";
  await deps.serial(bastion.id, () =>
    writeRoom(bastion, roomId, edit(readPlan(bastion).plan)),
  );
  return "saved";
}

/** A removed facility's queue goes with it. */
export async function forgetRoom(
  bastion: FlagDocument,
  roomId: string,
): Promise<void> {
  if (readPlan(bastion).plan[roomId])
    await bastion.unsetFlag(MODULE_ID, `${WEEK_PLAN_FLAG}.${roomId}`);
}
