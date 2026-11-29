import type { DepositRequest } from "../domain/deposit.ts";
import { deposit } from "./deposit.ts";
import type { Caller, GmAction } from "./gm-handlers.ts";
import { ownedBy } from "./gm-owned.ts";
import { refused } from "./gm-request.ts";
import {
  forfeitEntry,
  payEntry,
  waiveEntry,
  type PaymentDeps,
  type SettleOutcome,
} from "./payments.ts";
import type { ActorDocument } from "./types.ts";
import { disbandUnfed } from "./upkeep.ts";

/**
 * Paying, forfeiting, waiving and Deposit on the GM's client
 * (docs/PLAN.md 9): the asking client sends ids and counts, the GM's
 * client checks who asks and moves the coins itself.
 */
export const SETTLE_ACTION = "settleEntry";
export const DEPOSIT_ACTION = "deposit";

export type SettleHow = "pay" | "forfeit" | "waive" | "disband";

const SETTLERS: Readonly<
  Record<
    SettleHow,
    (c: ActorDocument, id: string, d: PaymentDeps) => Promise<SettleOutcome>
  >
> = {
  pay: payEntry,
  forfeit: forfeitEntry,
  waive: waiveEntry,
  disband: disbandUnfed,
};

/** Only a GM waives or disbands; the owner pays and forfeits. */
const GM_ONLY: ReadonlySet<SettleHow> = new Set(["waive", "disband"]);

export interface SettleDeps extends PaymentDeps {
  readonly userOwns: (userId: string, actor: ActorDocument) => boolean;
  /** Why an owner can't pay this entry now (an event's, while away). */
  readonly payRefusal?: (
    character: ActorDocument,
    entryId: string,
  ) => string | undefined;
  /** After a payment or a waiver: the event choice it ends (8.7). */
  readonly afterSettle?: (
    character: ActorDocument,
    entryId: string,
  ) => Promise<void>;
}

const ID = /^[A-Za-z0-9]{1,64}$/;
const DENOMINATIONS: ReadonlySet<string> = new Set([
  "pp",
  "gp",
  "ep",
  "sp",
  "cp",
]);
const MAX_COUNT_TEXT = 12;

type Raw = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What the GM's client may do here, on the caller's rights. */
function asCaller(deps: SettleDeps, caller: Caller): PaymentDeps {
  return { ...deps, isGM: () => caller.isGM, canManage: () => true };
}

export function settleAction(deps: SettleDeps): GmAction {
  return (raw, caller) => {
    if (!isRecord(raw) || typeof raw.how !== "string")
      return refused("malformed");
    // A string only: a list like ["waive"] would pass the lookups below.
    const how = raw.how as SettleHow;
    if (!Object.hasOwn(SETTLERS, how)) return refused("malformed");
    if (typeof raw.entryId !== "string" || !ID.test(raw.entryId))
      return refused("malformed");
    if (GM_ONLY.has(how) && !caller.isGM) return refused("forbidden");
    const owned = ownedBy(raw.characterUuid, caller, deps);
    if (!("character" in owned)) return owned;
    const entryId = raw.entryId;
    return {
      key: owned.character.uuid,
      run: async () => {
        const refusal =
          how === "pay" && !caller.isGM
            ? deps.payRefusal?.(owned.character, entryId)
            : undefined;
        if (refusal) return { ok: true, value: refusal };
        const outcome = await SETTLERS[how](
          owned.character,
          entryId,
          asCaller(deps, caller),
        );
        if (outcome === "settled" && (how === "pay" || how === "waive"))
          await deps
            .afterSettle?.(owned.character, entryId)
            .catch(deps.onError);
        return { ok: true, value: outcome };
      },
    };
  };
}

/** The counts typed in the Deposit form, by denomination. */
function readCoins(raw: unknown): DepositRequest | undefined {
  if (!isRecord(raw)) return undefined;
  const entries = Object.entries(raw);
  const fine = entries.every(
    ([key, value]) =>
      DENOMINATIONS.has(key) &&
      (typeof value === "number" ||
        (typeof value === "string" && value.length <= MAX_COUNT_TEXT)),
  );
  return fine ? Object.fromEntries(entries) : undefined;
}

export function depositAction(deps: SettleDeps): GmAction {
  return (raw, caller) => {
    const coins = isRecord(raw) ? readCoins(raw.coins) : undefined;
    if (!isRecord(raw) || !coins) return refused("malformed");
    const owned = ownedBy(raw.characterUuid, caller, deps);
    if (!("character" in owned)) return owned;
    return {
      key: owned.character.uuid,
      run: async () => {
        const outcome = await deposit(owned.character, coins, {
          port: deps.port,
          settings: deps.settings,
          isGM: () => caller.isGM,
          canManage: () => true,
        });
        return { ok: true, value: outcome };
      },
    };
  };
}
