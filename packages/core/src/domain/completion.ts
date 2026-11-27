import type { LedgerEntry } from "./ledger.ts";

export interface ItemResult {
  readonly uuid: string;
  readonly quantity: number;
}

/** An order a facility finished, as dnd5e's `advanceTurn` reports it. */
export interface Completion {
  readonly facilityId: string;
  readonly order: string;
  readonly items: readonly ItemResult[];
  readonly gold: number;
  /** World time, in seconds. */
  readonly completedAt: number;
}

/** Where finished orders' results go (setting). */
export type DeliveryTarget = "bastion" | "owner" | "chat";

export interface CompletionContext {
  readonly target: DeliveryTarget;
  /** The order's cost, when it is to be paid on completion. */
  readonly owed?: LedgerEntry;
}

export interface LockedBatch {
  readonly items: readonly ItemResult[];
  readonly ledgerId: string;
  readonly completedAt: number;
}

export type CompletionPlan =
  | { readonly kind: "none" }
  | { readonly kind: "native" }
  | {
      readonly kind: "deliver";
      readonly target: Exclude<DeliveryTarget, "chat">;
      readonly items: readonly ItemResult[];
      readonly gold: number;
      readonly key: string;
    }
  | {
      readonly kind: "lock";
      readonly batch: LockedBatch;
      readonly key: string;
    };

/** Identifies one completion, so its results are handled once. */
export function completionKey(c: Completion): string {
  return `${c.facilityId}@${String(c.completedAt)}:${c.order}`;
}

/**
 * What to do with a finished order's results. Items whose cost waits for
 * completion are locked whatever the delivery target, so they can't be
 * claimed from chat unpaid.
 */
export function planCompletion(
  completion: Completion,
  context: CompletionContext,
): CompletionPlan {
  const { items, gold } = completion;
  if (items.length === 0 && gold <= 0) return { kind: "none" };
  const key = completionKey(completion);
  if (context.owed?.status === "locked" && items.length > 0)
    return {
      kind: "lock",
      batch: {
        items,
        ledgerId: context.owed.id,
        completedAt: completion.completedAt,
      },
      key,
    };
  if (context.target === "chat") return { kind: "native" };
  return { kind: "deliver", target: context.target, items, gold, key };
}
