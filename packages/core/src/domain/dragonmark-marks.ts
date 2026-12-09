/**
 * The Dragonmark Outpost's houses for the Bastion window
 * (docs/PLAN-KHORVAIRE-ROOMS.md 4.3): the 13 to pick from, each with the
 * dragonmark its heirs carry (the mark feat's identifier after "mark-"),
 * for the house the list starts on. Two houses share the Mark of Shadow;
 * aberrant marks have none.
 */
const HOUSE_MARKS = {
  cannith: "making",
  deneith: "sentinel",
  ghallanda: "hospitality",
  jorasco: "healing",
  kundarak: "warding",
  lyrandar: "storm",
  medani: "detection",
  orien: "passage",
  phiarlan: "shadow",
  sivis: "scribing",
  tharashk: "finding",
  thuranni: "shadow",
  vadalis: "handling",
} as const;
export type House = keyof typeof HOUSE_MARKS;
export const HOUSES = Object.keys(HOUSE_MARKS) as readonly House[];

export const isHouse = (raw: unknown): raw is House =>
  (HOUSES as readonly unknown[]).includes(raw);

interface Doc {
  readonly type: string;
  readonly system: unknown;
}

/**
 * The house of the owner's dragonmark (a feat "mark-making" and so on),
 * when only one house has the owner's marks.
 */
export function markHouse(items: readonly Doc[]): House | undefined {
  const feats = new Set(
    items
      .filter((item) => item.type === "feat")
      .map(
        (item) => (item.system as { identifier?: unknown } | null)?.identifier,
      ),
  );
  const houses = HOUSES.filter((house) =>
    feats.has(`mark-${HOUSE_MARKS[house]}`),
  );
  return houses.length === 1 ? houses[0] : undefined;
}
