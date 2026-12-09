/**
 * The Artificer's Forge's extra charge (docs/PLAN-KHORVAIRE-ROOMS.md
 * 4.1): in a rest at the bastion, each of the owner's magic items that
 * regains charges regains one more, up to its max. dnd5e lists the rest's
 * item updates as `{ _id, system: { uses: { spent } } }`, the new spent
 * count (its `mergeObject` expands dotted keys); this reads them and gives
 * back new ones, never changing the old.
 */
export interface ExtraCharges {
  /** dnd5e's item updates, one charge more where the Forge gives it. */
  readonly updates: readonly unknown[];
  /** The items given one more charge. */
  readonly ids: readonly string[];
}

interface ItemUpdate {
  readonly _id?: unknown;
  readonly system?: { readonly uses?: { readonly spent?: unknown } };
}

/**
 * `before` holds the spent uses of each of the owner's magic items before
 * the rest. An item gets one more only where the rest lowered its count
 * and some charge is still spent.
 */
export function oneMoreCharge(
  updates: readonly unknown[],
  before: ReadonlyMap<unknown, number>,
): ExtraCharges {
  const ids: string[] = [];
  const next = updates.map((raw) => {
    const update = raw as ItemUpdate | null;
    const uses = update?.system?.uses;
    const now = uses?.spent;
    const was = before.get(update?._id) ?? 0;
    // Also false for NaN.
    if (typeof now !== "number" || !(now >= 1 && now < was)) return raw;
    ids.push(String(update?._id));
    const system = { ...update?.system, uses: { ...uses, spent: now - 1 } };
    return { ...update, system };
  });
  return { updates: next, ids };
}
