import type { PlaceableType } from "./room-geometry.ts";

/**
 * What a preset records of each placeable: its visibility and a few looks
 * (docs/PLAN-ROOM-PRESETS.md 4.2, decision 3), shaped like the document's
 * own data so an update can write it back. Every value is checked by kind
 * and size, whether read from a document or from a stored preset.
 */

/** A recorded look: the chosen fields, nested as in the document. */
export type Look = Readonly<Record<string, unknown>>;

type Kind =
  | "bool"
  | "alpha"
  | "radius"
  | "color"
  | "file"
  | "text"
  | "animation"
  | "speed"
  | "intensity"
  | "door";

const MAX_FILE = 1024;
const MAX_TEXT = 2000;
const MAX_ANIMATION = 64;
const MAX_RADIUS = 1_000_000;
const DOOR_STATES: readonly unknown[] = [0, 1, 2];
const COLOR = /^#[0-9a-f]{6}$/i;

const isNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

const between = (v: unknown, min: number, max: number): boolean =>
  isNumber(v) && v >= min && v <= max;

const whole = (v: unknown, min: number, max: number): boolean =>
  between(v, min, max) && Number.isInteger(v);

const shortText = (v: unknown, max: number): boolean =>
  typeof v === "string" && v.length <= max;

const CHECKS: Readonly<Record<Kind, (v: unknown) => boolean>> = {
  bool: (v) => typeof v === "boolean",
  alpha: (v) => between(v, 0, 1),
  radius: (v) => between(v, 0, MAX_RADIUS),
  color: (v) => v === null || (typeof v === "string" && COLOR.test(v)),
  file: (v) => v === null || shortText(v, MAX_FILE),
  text: (v) => shortText(v, MAX_TEXT),
  animation: (v) => v === null || (shortText(v, MAX_ANIMATION) && v !== ""),
  speed: (v) => whole(v, 0, 10),
  intensity: (v) => whole(v, 1, 10),
  door: (v) => DOOR_STATES.includes(v),
};

/**
 * Fields Foundry may leave unset, and what they read as then: a drawing's
 * text stays unset until the GM types some; an image or sound may have
 * no file.
 */
const MISSING: Readonly<Record<string, unknown>> = {
  "texture.src": null,
  path: null,
  text: "",
};

/** The fields recorded per type: a dotted path into the data, and its kind. */
const FIELDS: Readonly<
  Record<PlaceableType, readonly (readonly [string, Kind])[]>
> = {
  Tile: [
    ["hidden", "bool"],
    ["alpha", "alpha"],
    ["texture.src", "file"],
  ],
  AmbientLight: [
    ["hidden", "bool"],
    ["config.bright", "radius"],
    ["config.dim", "radius"],
    ["config.color", "color"],
    ["config.alpha", "alpha"],
    ["config.animation.type", "animation"],
    ["config.animation.speed", "speed"],
    ["config.animation.intensity", "intensity"],
  ],
  AmbientSound: [
    ["hidden", "bool"],
    ["path", "file"],
    ["volume", "alpha"],
  ],
  Wall: [["ds", "door"]],
  Drawing: [
    ["hidden", "bool"],
    ["text", "text"],
  ],
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function valueAt(data: unknown, path: string): unknown {
  let at: unknown = data;
  for (const key of path.split(".")) {
    if (!isRecord(at) || !Object.hasOwn(at, key)) return undefined;
    at = at[key];
  }
  return at;
}

/** A copy of `look` with `value` set at the path, creating objects on the way. */
function withValue(look: Look, keys: readonly string[], value: unknown): Look {
  const [key, ...rest] = keys;
  if (key === undefined) return look;
  if (rest.length === 0) return { ...look, [key]: value };
  const inner = isRecord(look[key]) ? look[key] : {};
  return { ...look, [key]: withValue(inner, rest, value) };
}

/**
 * The look a preset records, read from a document's data or a stored
 * preset; undefined when any field is missing or of the wrong kind.
 */
export function readLook(type: PlaceableType, data: unknown): Look | undefined {
  if (!isRecord(data)) return undefined;
  let look: Look = {};
  for (const [path, kind] of FIELDS[type]) {
    const found = valueAt(data, path);
    const value = found === undefined ? MISSING[path] : found;
    if (!CHECKS[kind](value)) return undefined;
    look = withValue(look, path.split("."), value);
  }
  return look;
}

/** Whether a field is left as it is: as wanted, or changed by hand. */
function kept(
  path: string,
  wanted: unknown,
  current: Look,
  previous: Look | undefined,
): boolean {
  const now = valueAt(current, path);
  if (now === wanted) return true;
  // Not as the last preset left it: the GM changed it by hand.
  return previous !== undefined && now !== valueAt(previous, path);
}

/**
 * What to write so a placeable takes the target look: the differing
 * fields as dotted paths, all of them when the current look is unknown;
 * undefined when nothing differs. Given the look the last preset gave it,
 * a field that no longer holds that value was changed by hand and stays.
 */
export function lookUpdate(
  type: PlaceableType,
  target: Look,
  current: Look | undefined,
  previous?: Look,
): Readonly<Record<string, unknown>> | undefined {
  const changes = FIELDS[type].flatMap(([path]) => {
    const wanted = valueAt(target, path);
    if (current !== undefined && kept(path, wanted, current, previous))
      return [];
    return [[path, wanted] as const];
  });
  return changes.length > 0 ? Object.fromEntries(changes) : undefined;
}
