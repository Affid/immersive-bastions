import { MODULE_ID } from "../constants.ts";
import {
  lockMaintain,
  lockTravel,
  takeBackMaintain,
} from "../domain/order-lock.ts";
import type { TurnRecord } from "../domain/turn-mode.ts";
import { FLAG, readTurnRecord } from "./flags.ts";
import type { Owned } from "./gm-owned.ts";
import type { OrderChangeDeps } from "./order-cancel-run.ts";

/**
 * Maintain while owners may change orders (docs/PLAN-PLAY-FIXES.md 6), on
 * the active GM's client, in the bastion's turn queue: "Give orders
 * instead" takes an open Maintain back; a GM's lock rolls its event, once,
 * or a Travel's.
 */
type MaintainDeps = Pick<
  OrderChangeDeps,
  "settings" | "serial" | "gm" | "kit" | "rollEvent" | "onError"
>;

/** Changes the turn record when `change` gives one; whether it did. */
function changeTurn(
  owned: Owned,
  deps: MaintainDeps,
  change: (record: TurnRecord) => TurnRecord | undefined,
  then?: () => Promise<void>,
): Promise<boolean> {
  const { bastion } = owned;
  return deps.serial(bastion.id, async () => {
    const next = change(readTurnRecord(bastion));
    if (!next) return false;
    await bastion.setFlag(MODULE_ID, FLAG.turnRecord, next);
    await then?.();
    return true;
  });
}

/** "Give orders instead": none once its event rolled or the setting is off. */
export async function takeBackTurn(
  owned: Owned,
  deps: MaintainDeps,
): Promise<"taken-back" | "locked"> {
  if (!deps.settings().changeOrders) return "locked";
  return (await changeTurn(owned, deps, takeBackMaintain))
    ? "taken-back"
    : "locked";
}

/**
 * A GM's lock: an open Maintain locks and its event is rolled, once; so
 * is an open Travel's (docs/PLAN-KHORVAIRE-ROOMS.md 5). Whether it was
 * Maintain, which the GM's count names.
 */
export async function lockMaintainTurn(
  owned: Owned,
  deps: MaintainDeps,
): Promise<boolean> {
  const roll = () => deps.kit.rollOnce(owned.character, owned.bastion, deps);
  if (await changeTurn(owned, deps, lockMaintain, roll)) return true;
  await changeTurn(owned, deps, lockTravel, roll);
  return false;
}
