/**
 * The Construct Forge's constructs (Forge of the Artificer,
 * docs/PLAN-KHORVAIRE-ROOMS.md 2.2 and 4.2): each with the days and gold
 * the book gives it, by its document id, which is the same in every pack
 * that has it. Facts only, no book text.
 */

export interface Construct {
  readonly id: string;
  /** Its name's key in the language file. */
  readonly key: string;
  readonly days: number;
  readonly gold: number;
  /** The module that brings it when no pack has it: Monster Manual or the book. */
  readonly needs: "mm" | "efa";
}

/** The packs a construct is looked for in, in this order. */
export const CONSTRUCT_PACKS: readonly string[] = Object.freeze([
  "dnd5e.actors24",
  "dnd-monster-manual.actors",
  "dnd-forge-artificer.actors",
]);

const row = (
  id: string,
  key: string,
  days: number,
  gold: number,
  needs: Construct["needs"] = "mm",
): Construct => Object.freeze({ id, key, days, gold, needs });

export const CONSTRUCTS: readonly Construct[] = Object.freeze([
  row("mmAnimatedArmor0", "animatedArmor", 14, 1000),
  row("mmAnimatedBroom0", "animatedBroom", 7, 250),
  row("mmAnimatedFlying", "animatedFlyingSword", 7, 250),
  row("mmAnimatedRugOfS", "animatedRug", 21, 2000),
  row("mmHelmedHorror00", "helmedHorror", 42, 5000),
  row("mmScarecrow00000", "scarecrow", 14, 1000),
  row("mmShieldGuardian", "shieldGuardian", 63, 25000),
  row("efaWarforgedTita", "warforgedTitan", 250, 200000, "efa"),
]);

/** The construct's uuid in each pack, in the order they are looked in. */
export function constructUuids(construct: Construct): readonly string[] {
  return CONSTRUCT_PACKS.map(
    (pack) => `Compendium.${pack}.Actor.${construct.id}`,
  );
}

const SOURCE = /^Compendium\.([a-z0-9-]+\.[a-z0-9]+)\.Actor\.([A-Za-z0-9]+)$/;

/** The construct a source uuid names in one of the packs; else none. */
export function constructOf(sourceUuid: unknown): Construct | undefined {
  if (typeof sourceUuid !== "string") return undefined;
  const [, pack, id] = SOURCE.exec(sourceUuid) ?? [];
  if (!pack || !CONSTRUCT_PACKS.includes(pack)) return undefined;
  return CONSTRUCTS.find((c) => c.id === id);
}
