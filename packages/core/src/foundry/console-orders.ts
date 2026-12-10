import { MODULE_ID } from "../constants.ts";
import { lockedIds, maintainOpen } from "../domain/order-lock.ts";
import { onPress, type BusyButton } from "./busy.ts";
import type { RowOrders } from "./console-orders-view.ts";
import { readTurnRecord } from "./flags.ts";
import { refusalText } from "./gm-refusal.ts";
import { cancelOrderAsked, type OrderUiDeps } from "./order-actions.ts";
import { ORDER_CHANGE_ACTION } from "./order-change-wiring.ts";
import { orderLines } from "./order-open.ts";
import { recordsOf } from "./order-records.ts";
import type { FoundryPort } from "./port.ts";
import type { ModuleSettings } from "./settings.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Orders on the Turn Console (docs/PLAN-PLAY-FIXES.md 6): a row's
 * running orders, what is open and what is locked; Lock orders for
 * everyone or one character, Unlock, and a GM's Cancel. Each a request
 * to the active GM's client.
 */
export function rowOrders(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: {
    readonly port: FoundryPort;
    readonly settings: () => ModuleSettings;
  },
): RowOrders {
  const { changeOrders } = deps.settings();
  const lines = orderLines(character, bastion, deps.port);
  const maintain = maintainOpen(readTurnRecord(bastion), changeOrders) ? 1 : 0;
  return {
    lines,
    changeOrders,
    open: lines.filter((line) => line.open).length + maintain,
    locked: lockedIds(recordsOf(bastion)).length,
  };
}

interface Clickable extends BusyButton {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  addEventListener(type: "click", fn: () => void): void;
}

export interface OrdersRoot {
  querySelector(selector: string): Clickable | null;
  querySelectorAll(selector: string): Iterable<Clickable>;
}

const T = `${MODULE_ID}.orderChange.console`;

/** Lock or Unlock one character's orders; how many it changed. */
async function lockOne(
  uuid: string,
  how: "lock" | "unlock",
  deps: OrderUiDeps,
): Promise<number> {
  const answer = await deps.askGm(ORDER_CHANGE_ACTION, {
    characterUuid: uuid,
    how,
  });
  if (!answer.ok) {
    deps.port.notify("warn", refusalText(answer.code, deps.port));
    return 0;
  }
  const value = answer.value as
    { count?: unknown; maintain?: unknown } | undefined;
  const count = typeof value?.count === "number" ? value.count : 0;
  return count + (value?.maintain === true ? 1 : 0);
}

async function lockAll(
  uuids: readonly string[],
  how: "lock" | "unlock",
  deps: OrderUiDeps,
): Promise<void> {
  // One at a time: each waits for the one before on the GM's client.
  const total = await uuids.reduce<Promise<number>>(
    async (sum, uuid) => (await sum) + (await lockOne(uuid, how, deps)),
    Promise.resolve(0),
  );
  const key = how === "lock" ? "locked" : "unlocked";
  deps.port.notify(
    "info",
    deps.port.localize(`${T}.${key}`, { count: String(total) }),
  );
}

async function cancelFrom(button: Clickable, deps: OrderUiDeps): Promise<void> {
  const { ibOrderCancel: facilityId, ibOrderUuid: uuid } = button.dataset;
  const character = deps.port.characters().find((c) => c.uuid === uuid);
  if (!character || !facilityId) return;
  await cancelOrderAsked(character, facilityId, false, deps);
}

export function wireOrders(root: OrdersRoot, deps: OrderUiDeps): void {
  const locks = [...root.querySelectorAll("[data-ib-orders-lock]")];
  const uuids = (buttons: readonly Clickable[], key: string) =>
    buttons.flatMap((b) => b.dataset[key] ?? []);
  const lockAllButton = root.querySelector("[data-ib-console='lock']");
  if (lockAllButton)
    onPress(
      lockAllButton,
      () => lockAll(uuids(locks, "ibOrdersLock"), "lock", deps),
      deps.onError,
    );
  for (const button of locks)
    onPress(
      button,
      () => lockAll(uuids([button], "ibOrdersLock"), "lock", deps),
      deps.onError,
    );
  for (const button of root.querySelectorAll("[data-ib-orders-unlock]"))
    onPress(
      button,
      () => lockAll(uuids([button], "ibOrdersUnlock"), "unlock", deps),
      deps.onError,
    );
  for (const button of root.querySelectorAll("[data-ib-order-cancel]"))
    onPress(button, () => cancelFrom(button, deps), deps.onError);
}
