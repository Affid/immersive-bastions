import { MODULE_ID } from "../constants.ts";
import type { RoomOutcome } from "../domain/forecast.ts";
import { goldText } from "./html.ts";

/**
 * What the next turn does to a room, in words: shared by the Turn Console,
 * the Bastion window's Rooms tab and a run's summary, so it stays in the
 * entry while those windows load on demand.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.console`;

/** dnd5e's name for the order; a plain word when none is named. */
const orderName = (order: string, l: Localize): string =>
  order ? l(`DND5E.FACILITY.Orders.${order}.inf`) : l(`${T}.anOrder`);

function completeText(
  outcome: Extract<RoomOutcome, { kind: "complete" }>,
  l: Localize,
): string {
  const order = orderName(outcome.order, l);
  const results = [
    ...outcome.items.map((i) =>
      l(`${T}.item`, { quantity: String(i.quantity), name: i.name }),
    ),
    ...(outcome.gold > 0
      ? [`${goldText(outcome.gold)} ${l(`${MODULE_ID}.coins.gp`)}`]
      : []),
  ];
  const done =
    results.length > 0
      ? l(`${T}.outcome.completeWith`, { order, result: results.join(", ") })
      : l(`${T}.outcome.complete`, { order });
  return outcome.owedGp > 0
    ? `${done} ${l(`${T}.outcome.owed`, { gold: goldText(outcome.owedGp) })}`
    : done;
}

/** What the next turn does to a room, in words. */
export function outcomeText(outcome: RoomOutcome, l: Localize): string {
  switch (outcome.kind) {
    case "awaiting":
      return l(`${T}.outcome.awaiting`, {
        order: orderName(outcome.order, l),
      });
    case "repair":
      return outcome.paused
        ? l(`${T}.outcome.repairPaused`, {
            order: orderName(outcome.paused, l),
          })
        : l(`${T}.outcome.repair`);
    case "idle":
      return l(`${T}.outcome.${outcome.maintain ? "idleMaintain" : "idle"}`);
    case "progress":
      return l(`${T}.outcome.progress`, {
        order: orderName(outcome.order, l),
        days: String(outcome.daysLeft),
      });
    case "complete":
      return completeText(outcome, l);
  }
}
