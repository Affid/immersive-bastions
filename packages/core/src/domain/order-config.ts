/**
 * A saved order: the usage config dnd5e's order dialog returned, cut down
 * to what an order uses. It lives in a flag owners can write, so it is
 * checked on every read, and replayed only after the check.
 */

/** dnd5e orders a room can queue; Maintain and repair aren't room orders. */
const QUEUEABLE: ReadonlySet<string> = new Set([
  "build",
  "change",
  "craft",
  "empower",
  "enlarge",
  "harvest",
  "recruit",
  "research",
  "trade",
]);

export function isQueueable(order: string): boolean {
  return QUEUEABLE.has(order);
}

export interface OrderConfig {
  readonly costs: { readonly days: number; readonly gold: number };
  readonly craft?: {
    readonly item: string;
    readonly quantity?: number;
    readonly buyBaseItem?: boolean;
  };
  readonly trade?: {
    readonly sell?: boolean;
    readonly stock?: { readonly value?: number; readonly stocked?: boolean };
    readonly creatures?: {
      readonly buy?: readonly string[];
      readonly sell?: readonly boolean[];
      readonly price?: number;
    };
  };
  readonly building?: { readonly size: string };
}

/** Far above any real order; a bigger number is a forged flag. */
const MAX_DAYS = 3650;
const MAX_GOLD = 10_000_000;
const MAX_QUANTITY = 10_000;
const MAX_CREATURES = 20;
const UUID = /^(Compendium|Item|Actor)\.[A-Za-z0-9._-]{1,200}$/;
const SIZE = /^[a-z]{1,20}$/;

type Raw = Readonly<Record<string, unknown>>;

/** Marks a part as present but broken, so the whole config is refused. */
const BROKEN = Symbol("broken");
type Part<T> = T | undefined | typeof BROKEN;

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const wholeIn = (value: unknown, max: number): value is number =>
  Number.isSafeInteger(value) &&
  (value as number) >= 0 &&
  (value as number) <= max;

/** A count dnd5e's form may leave blank (null), which it treats as 0. */
function count(value: unknown, max: number): number | undefined {
  if (value === null || value === undefined) return 0;
  return wholeIn(value, max) ? value : undefined;
}

function costs(raw: unknown): OrderConfig["costs"] | undefined {
  if (!isRecord(raw)) return undefined;
  const days = count(raw.days, MAX_DAYS);
  const gold = count(raw.gold, MAX_GOLD);
  return days === undefined || gold === undefined ? undefined : { days, gold };
}

function craft(raw: unknown): Part<OrderConfig["craft"]> {
  if (raw === undefined) return undefined;
  if (!isRecord(raw) || typeof raw.item !== "string" || !UUID.test(raw.item))
    return BROKEN;
  const { quantity, buyBaseItem } = raw;
  if (
    quantity !== undefined &&
    (!wholeIn(quantity, MAX_QUANTITY) || quantity < 1)
  )
    return BROKEN;
  return {
    item: raw.item,
    ...(quantity === undefined ? {} : { quantity }),
    ...(typeof buyBaseItem === "boolean" ? { buyBaseItem } : {}),
  };
}

function stock(raw: unknown): Part<{ value?: number; stocked?: boolean }> {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) return BROKEN;
  if (raw.value !== undefined && !wholeIn(raw.value, MAX_GOLD)) return BROKEN;
  return {
    ...(raw.value === undefined ? {} : { value: raw.value }),
    ...(typeof raw.stocked === "boolean" ? { stocked: raw.stocked } : {}),
  };
}

type Creatures = NonNullable<NonNullable<OrderConfig["trade"]>["creatures"]>;

function creatures(raw: unknown): Part<Creatures> {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) return BROKEN;
  const buy: unknown = raw.buy ?? [];
  const sell: unknown = raw.sell ?? [];
  if (!Array.isArray(buy) || !Array.isArray(sell)) return BROKEN;
  if (buy.length > MAX_CREATURES || sell.length > MAX_CREATURES) return BROKEN;
  // dnd5e leaves empty slots in `buy` and ignores them.
  const bought: unknown[] = buy.filter((u) => u !== "" && u !== null);
  const sold: unknown[] = sell;
  if (!bought.every((u): u is string => typeof u === "string" && UUID.test(u)))
    return BROKEN;
  if (!sold.every((s): s is boolean => typeof s === "boolean")) return BROKEN;
  if (raw.price !== undefined && !wholeIn(raw.price, MAX_GOLD)) return BROKEN;
  return {
    buy: bought,
    sell: sold,
    ...(raw.price === undefined ? {} : { price: raw.price }),
  };
}

function trade(raw: unknown): Part<OrderConfig["trade"]> {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) return BROKEN;
  const s = stock(raw.stock);
  const c = creatures(raw.creatures);
  if (s === BROKEN || c === BROKEN) return BROKEN;
  return {
    ...(typeof raw.sell === "boolean" ? { sell: raw.sell } : {}),
    ...(s ? { stock: s } : {}),
    ...(c ? { creatures: c } : {}),
  };
}

function building(raw: unknown): Part<OrderConfig["building"]> {
  if (raw === undefined) return undefined;
  return isRecord(raw) && typeof raw.size === "string" && SIZE.test(raw.size)
    ? { size: raw.size }
    : BROKEN;
}

/** The order config if every part of it checks out; otherwise nothing. */
export function cleanOrderConfig(raw: unknown): OrderConfig | undefined {
  if (!isRecord(raw)) return undefined;
  const c = costs(raw.costs);
  const parts = {
    craft: craft(raw.craft),
    trade: trade(raw.trade),
    building: building(raw.building),
  };
  if (!c || Object.values(parts).includes(BROKEN)) return undefined;
  return {
    costs: c,
    ...Object.fromEntries(
      Object.entries(parts).filter(([, part]) => part !== undefined),
    ),
  };
}
