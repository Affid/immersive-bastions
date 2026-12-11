/**
 * The Manifest Zone's planes and the Museum's origins, and a charm key
 * for each, apart from the room kinds (docs/PLAN.md 13, item 339).
 * Kythri and Dal Quor have no charm. Names only, no book text.
 */
export const MANIFEST_PLANES = [
  "daanvi",
  "dolurrh",
  "fernia",
  "irian",
  "lamannia",
  "mabar",
  "risia",
  "shavarath",
  "syrania",
  "thelanis",
  "xoriat",
] as const;
export type ManifestPlane = (typeof MANIFEST_PLANES)[number];

export const isManifestPlane = (value: unknown): value is ManifestPlane =>
  typeof value === "string" &&
  (MANIFEST_PLANES as readonly string[]).includes(value);

/** The Zone's plane, a flag its owner writes (docs/PLAN.md 13, item 345): checked on every read. */
export const readPlane = (raw: unknown): ManifestPlane | undefined =>
  isManifestPlane(raw) ? raw : undefined;

/**
 * The owner picks the plane once, and again while the Zone relinks after
 * a move (docs/PLAN.md 13, item 347); a GM changes it at any time.
 */
export const canPickPlane = (
  stored: ManifestPlane | undefined,
  isGM: boolean,
  relinking = false,
): boolean => isGM || relinking || stored === undefined;

export const MUSEUM_ORIGINS = [
  "argonnessen",
  "ashtakala",
  "dhakaan",
  "khyber",
  "xendrik",
] as const;
export type MuseumOrigin = (typeof MUSEUM_ORIGINS)[number];

export type ManifestCharm = `manifest${Capitalize<ManifestPlane>}`;
export type MuseumCharm = `museum${Capitalize<MuseumOrigin>}`;

const keyOf = <P extends string, N extends string>(
  prefix: P,
  name: N,
): `${P}${Capitalize<N>}` =>
  `${prefix}${name.charAt(0).toUpperCase()}${name.slice(1)}` as `${P}${Capitalize<N>}`;

export const manifestCharm = (plane: ManifestPlane): ManifestCharm =>
  keyOf("manifest", plane);

export const museumCharm = (origin: MuseumOrigin): MuseumCharm =>
  keyOf("museum", origin);

export const MANIFEST_CHARMS: readonly ManifestCharm[] =
  MANIFEST_PLANES.map(manifestCharm);

export const MUSEUM_CHARMS: readonly MuseumCharm[] =
  MUSEUM_ORIGINS.map(museumCharm);

/** The Museum gives no charm while the owner holds one of its own. */
export function isMuseumCharm(value: string): value is MuseumCharm {
  return (MUSEUM_CHARMS as readonly string[]).includes(value);
}
