import type { DepositRequest } from "../domain/deposit.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { deposit } from "./deposit.ts";
import type { Caller, GmAction } from "./gm-handlers.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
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
}

const ID = /^[A-Za-z0-9]{1,64}$/;
const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;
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

interface Owned {
  readonly character: ActorDocument;
  readonly bastion: ActorDocument;
}

/** The character the caller may act for, and its bastion. */
function ownedBy(
  characterUuid: unknown,
  caller: Caller,
  deps: SettleDeps,
): Owned | GmAnswer {
  if (typeof characterUuid !== "string" || !ACTOR_UUID.test(characterUuid))
    return refused("malformed");
  const character = deps.port.fromUuidSync(characterUuid) as
    ActorDocument | undefined;
  if (character?.type !== "character") return refused("missing");
  if (!caller.isGM && !deps.userOwns(caller.id, character))
    return refused("forbidden");
  const bastion = findBastionActor(character, deps.port);
  return bastion ? { character, bastion } : refused("no-bastion");
}

/** What the GM's client may do here, on the caller's rights. */
function asCaller(deps: SettleDeps, caller: Caller): PaymentDeps {
  return { ...deps, isGM: () => caller.isGM, canManage: () => true };
}

export function settleAction(deps: SettleDeps): GmAction {
  return (raw, caller) => {
    if (!isRecord(raw)) return refused("malformed");
    const how = raw.how as SettleHow;
    if (!Object.hasOwn(SETTLERS, how)) return refused("malformed");
    if (typeof raw.entryId !== "string" || !ID.test(raw.entryId))
      return refused("malformed");
    if (GM_ONLY.has(how) && !caller.isGM) return refused("forbidden");
    const owned = ownedBy(raw.characterUuid, caller, deps);
    if (!("character" in owned)) return owned;
    const entryId = raw.entryId;
    return {
      key: owned.bastion.id,
      run: async () => {
        const outcome = await SETTLERS[how](
          owned.character,
          entryId,
          asCaller(deps, caller),
        );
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
      key: owned.bastion.id,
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
