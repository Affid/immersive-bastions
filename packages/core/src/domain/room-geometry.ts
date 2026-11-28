/**
 * Where a placeable sits, to tell whether it is in a room
 * (docs/PLAN-ROOM-PRESETS.md 2): one test point per type, read from the
 * document's data, and whether it shares a level with the room. Foundry's
 * region does the inside test itself.
 */

export type PlaceableType =
  "Tile" | "AmbientLight" | "AmbientSound" | "Wall" | "Drawing";

export const PLACEABLE_TYPES: readonly PlaceableType[] = [
  "Tile",
  "AmbientLight",
  "AmbientSound",
  "Wall",
  "Drawing",
];

export interface Point {
  readonly x: number;
  readonly y: number;
}

type Data = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Data =>
  typeof value === "object" && value !== null;

const num = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const numOr = (value: unknown, fallback: number): number =>
  num(value) ?? fallback;

function position(data: Data): Point | undefined {
  const x = num(data.x);
  const y = num(data.y);
  return x === undefined || y === undefined ? undefined : { x, y };
}

/**
 * A tile's centre. In v14 its `x, y` is its anchor (the centre by
 * default), so the centre is the anchor's offset turned by the rotation,
 * as Foundry's own rectangle shape works it out.
 */
function tileCentre(data: Data): Point | undefined {
  const at = position(data);
  const width = num(data.width);
  const height = num(data.height);
  if (!at || width === undefined || height === undefined) return undefined;
  const texture = isRecord(data.texture) ? data.texture : {};
  const angle = (numOr(data.rotation, 0) * Math.PI) / 180;
  const dx = (0.5 - numOr(texture.anchorX, 0.5)) * width;
  const dy = (0.5 - numOr(texture.anchorY, 0.5)) * height;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: at.x + cos * dx - sin * dy, y: at.y + sin * dx + cos * dy };
}

function wallMiddle(data: Data): Point | undefined {
  const c = Array.isArray(data.c) ? data.c.map(num) : [];
  const [x1, y1, x2, y2] = c;
  if (c.length !== 4 || [x1, y1, x2, y2].some((v) => v === undefined))
    return undefined;
  return { x: ((x1 ?? 0) + (x2 ?? 0)) / 2, y: ((y1 ?? 0) + (y2 ?? 0)) / 2 };
}

/** A drawing's `x, y` is its top-left corner; it turns about its centre. */
function drawingCentre(data: Data): Point | undefined {
  const at = position(data);
  const shape = isRecord(data.shape) ? data.shape : {};
  const width = num(shape.width);
  const height = num(shape.height);
  if (!at || width === undefined || height === undefined) return undefined;
  return { x: at.x + width / 2, y: at.y + height / 2 };
}

/** The point tested against a room's region; none when the data is odd. */
export function testPoint(
  type: PlaceableType,
  data: unknown,
): Point | undefined {
  if (!isRecord(data)) return undefined;
  switch (type) {
    case "Tile":
      return tileCentre(data);
    case "Wall":
      return wallMiddle(data);
    case "Drawing":
      return drawingCentre(data);
    default:
      return position(data);
  }
}

/**
 * Whether a placeable is on one of a room's levels; an empty set on
 * either side means every level, as in Foundry.
 */
export function onLevels(
  placeable: readonly string[],
  region: readonly string[],
): boolean {
  if (placeable.length === 0 || region.length === 0) return true;
  return placeable.some((level) => region.includes(level));
}
