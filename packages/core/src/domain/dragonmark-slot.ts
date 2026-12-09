/**
 * The Dragonmark Outpost's extra level 2 slot (docs/PLAN-KHORVAIRE-ROOMS.md
 * 4.3), decided on each long rest of the owner: given after one at the
 * bastion with a usable Outpost and a Dragonmark feat, kept by the next
 * such rest, ended by any other long rest.
 */
export interface SlotRest {
  readonly kind: "short" | "long";
  readonly atBastion: boolean;
  /** A built Outpost, not shut down. */
  readonly usable: boolean;
  /** The owner has a Dragonmark feat. */
  readonly marked: boolean;
  /** The slot's effect is on the owner now. */
  readonly held: boolean;
}

export type SlotStep = "give" | "keep" | "end" | "none";

export function outpostSlot(rest: SlotRest): SlotStep {
  if (rest.kind !== "long") return "none";
  if (rest.atBastion && rest.usable && rest.marked)
    return rest.held ? "keep" : "give";
  return rest.held ? "end" : "none";
}

/**
 * Whether the owner has a Dragonmark feat (a feat of subtype dragonmark).
 * The Bastion window's `dragonmarks` reads the same; kept apart so the
 * window and the GM's chunk share no file of their own.
 */
export const hasDragonmark = (
  items: readonly { readonly type: string; readonly system: unknown }[],
): boolean =>
  items.some(
    (item) =>
      item.type === "feat" &&
      (item.system as { type?: { subtype?: unknown } } | null)?.type
        ?.subtype === "dragonmark",
  );
