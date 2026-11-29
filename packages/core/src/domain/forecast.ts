/**
 * What the next bastion turn does, read without changing anything: for
 * each facility it follows dnd5e's `advanceTurn` and the module's hold on
 * rooms waiting for payment; for the bastion, the turn's end as
 * `closeTurn` decides it (docs/PLAN.md 8.1, Turn Console).
 */
import { isOpen, openEntriesFor, type Ledger } from "./ledger.ts";
import {
  closeTurn,
  type CloseOptions,
  type NeglectState,
  type Presence,
  type TurnMode,
  type TurnRecord,
} from "./turn-mode.ts";

export interface TradeInput {
  readonly operation: "buy" | "sell" | null;
  /** Goods in gp, or the creatures' value. */
  readonly value: number | null;
  /** Creatures pending sale; their value is sold whatever the stock. */
  readonly creatures: number;
  readonly stock: number;
  /** Percent added to the sale price. */
  readonly profit: number;
}

export interface FacilityInput {
  readonly id: string;
  readonly name: string;
  /** A special facility; basic ones do nothing without an order. */
  readonly special: boolean;
  readonly disabled: boolean;
  readonly awaitingPayment: boolean;
  readonly lockedResults: boolean;
  readonly progress: {
    readonly value: number;
    readonly max: number | null;
    readonly order: string;
  };
  /** What a craft or harvest makes, by name; null when nothing is set. */
  readonly craft: {
    readonly itemName: string;
    readonly quantity: number;
  } | null;
  readonly trade?: TradeInput;
}

export interface ItemForecast {
  readonly name: string;
  readonly quantity: number;
}

export type RoomOutcome =
  /** The module holds the room: its order waits for payment. */
  | { readonly kind: "awaiting"; readonly order: string }
  /** Out of action this turn, then repaired; `paused` is the held order. */
  | { readonly kind: "repair"; readonly paused: string }
  /** No order; a special room counts as Maintain for dnd5e. */
  | { readonly kind: "idle"; readonly maintain: boolean }
  | {
      readonly kind: "progress";
      readonly order: string;
      readonly daysLeft: number;
    }
  | {
      readonly kind: "complete";
      readonly order: string;
      readonly items: readonly ItemForecast[];
      readonly gold: number;
      /** The results wait for this much gold (paid on completion). */
      readonly owedGp: number;
    };

export interface RoomForecast {
  readonly id: string;
  readonly name: string;
  /** Finished work waits for payment: no new orders until it's settled. */
  readonly locked: boolean;
  readonly outcome: RoomOutcome;
}

/** Orders whose completion hands over what `craft` names. */
const ITEM_ORDERS: ReadonlySet<string> = new Set(["craft", "harvest"]);

/** Gold from a finished sale, as dnd5e's trade order counts it. */
export function tradeGold(trade: TradeInput): number {
  if (trade.operation !== "sell" || trade.value === null) return 0;
  const sold =
    trade.creatures > 0 ? trade.value : Math.min(trade.value, trade.stock);
  return Math.floor(sold * (trade.profit / 100 + 1));
}

function completion(
  facility: FacilityInput,
  ledger: Ledger,
): Extract<RoomOutcome, { kind: "complete" }> {
  const { order } = facility.progress;
  const craft = ITEM_ORDERS.has(order) ? facility.craft : null;
  const owed = openEntriesFor(ledger, facility.id).find(
    (e) => e.status === "locked" && e.order === order,
  );
  return {
    kind: "complete",
    order,
    items: craft ? [{ name: craft.itemName, quantity: craft.quantity }] : [],
    gold: order === "trade" && facility.trade ? tradeGold(facility.trade) : 0,
    owedGp: owed?.amountGp ?? 0,
  };
}

function outcomeOf(
  facility: FacilityInput,
  days: number,
  ledger: Ledger,
): RoomOutcome {
  const { value, max, order } = facility.progress;
  if (facility.awaitingPayment) return { kind: "awaiting", order };
  if (facility.disabled) return { kind: "repair", paused: max ? order : "" };
  if (!max) return { kind: "idle", maintain: facility.special };
  const reached = Math.min(value + days, max);
  if (reached < max)
    return { kind: "progress", order, daysLeft: max - reached };
  return completion(facility, ledger);
}

/** What the next turn of `days` days does to one facility. */
export function forecastRoom(
  facility: FacilityInput,
  days: number,
  ledger: Ledger,
): RoomForecast {
  return {
    id: facility.id,
    name: facility.name,
    locked: facility.lockedResults,
    outcome: outcomeOf(facility, days, ledger),
  };
}

export interface BastionInput {
  /** The turn record, with the neglect count from the GM's state. */
  readonly record: TurnRecord;
  readonly presence: Presence;
  readonly options: CloseOptions;
  /** This turn's event was rolled, by the GM's state. */
  readonly eventRolled: boolean;
  readonly abandoned: boolean;
  readonly ledger: Ledger;
  /** Facilities with finished results not yet delivered. */
  readonly undelivered: number;
  readonly facilities: readonly FacilityInput[];
  /** The length of a bastion turn. */
  readonly days: number;
  /** Events waiting for the owner's answer (docs/PLAN.md 8.7). */
  readonly choices?: number;
}

export interface BastionForecast {
  readonly mode: TurnMode;
  readonly presence: Presence;
  /** Ending the turn makes it a Maintain turn, chosen or automatic. */
  readonly maintains: boolean;
  /** Ending the turn rolls the Bastion Event. */
  readonly rollsEvent: boolean;
  readonly eventRolled: boolean;
  /** Turns in a row without orders after this one (neglect). */
  readonly idleTurns: number;
  readonly neglect: NeglectState;
  readonly abandoned: boolean;
  readonly unpaid: { readonly count: number; readonly totalGp: number };
  /** Rooms holding finished work until it's paid for. */
  readonly locked: number;
  readonly undelivered: number;
  /** Events waiting for the owner's answer. */
  readonly choices: number;
  readonly rooms: readonly RoomForecast[];
}

/** What the next turn does to a bastion and each of its rooms. */
export function forecastBastion(input: BastionInput): BastionForecast {
  const eventRolled = input.eventRolled || input.record.eventRolled;
  const closed = closeTurn(
    { ...input.record, eventRolled },
    input.presence,
    input.options,
  );
  const open = Object.values(input.ledger).filter(isOpen);
  const rooms = input.facilities.map((f) =>
    forecastRoom(f, input.days, input.ledger),
  );
  return {
    mode: input.record.mode,
    presence: input.presence,
    maintains: closed.maintained,
    rollsEvent: closed.rollEvent && !input.abandoned,
    eventRolled,
    idleTurns: closed.next.idleTurns,
    neglect: closed.neglect,
    abandoned: input.abandoned,
    choices: input.choices ?? 0,
    unpaid: {
      count: open.length,
      totalGp: open.reduce((sum, e) => sum + e.amountGp, 0),
    },
    locked: rooms.filter((r) => r.locked).length,
    undelivered: input.undelivered,
    rooms,
  };
}
