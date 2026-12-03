/**
 * The setting books' rooms the module knows (docs/PLAN.md 8.13), by
 * kind (`room-kind.ts`), with the book each comes from: "hof" for
 * Forgotten Realms: Heroes of Faerûn, "efa" for Eberron: Forge of the
 * Artificer. Read by the Bastion window's cards.
 */

export type Book = "hof" | "efa";

export const BOOK_ROOMS: ReadonlyMap<string, Book> = new Map<string, Book>([
  ["amethyst-dragon-den", "hof"],
  ["cult-of-the-dragon-archive", "hof"],
  ["emerald-enclave-grove", "hof"],
  ["harper-hideout", "hof"],
  ["lords-alliance-noble-residence", "hof"],
  ["order-of-the-gauntlet-tournament-field", "hof"],
  ["red-wizard-necropolis", "hof"],
  ["zhentarim-travel-station", "hof"],
  ["artificers-forge", "efa"],
  ["construct-forge", "efa"],
  ["dragonmark-outpost", "efa"],
  ["inquisitive-agency", "efa"],
  ["kundarak-vault", "efa"],
  ["lyrandar-helm", "efa"],
  ["manifest-zone", "efa"],
  ["museum", "efa"],
  ["navigators-helm", "efa"],
  ["orien-helm", "efa"],
]);

export function bookOf(kind: string): Book | undefined {
  return BOOK_ROOMS.get(kind);
}
