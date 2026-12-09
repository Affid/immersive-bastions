/**
 * The Manifest Zone's planes and the Museum's origins, and a charm key
 * for each, apart from the room kinds (docs/PLAN-KHORVAIRE-ROOMS.md 6.1).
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
