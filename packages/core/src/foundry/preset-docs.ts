import { MODULE_ID } from "../constants.ts";
import { readLook, type Look } from "../domain/preset-look.ts";
import type { Placed } from "../domain/preset-plan.ts";
import type { PresetState } from "../domain/preset-state.ts";
import {
  isTag,
  readAppliedState,
  readPresets,
  type ReadPresets,
} from "../domain/presets.ts";
import {
  onLevels,
  PLACEABLE_TYPES,
  testPoint,
  type PlaceableType,
  type Point,
} from "../domain/room-geometry.ts";
import { FLAG } from "./flags.ts";

/**
 * Scenes, regions and placeables as room presets read them
 * (docs/PLAN-ROOM-PRESETS.md 4): tagged placeables and their looks, and
 * what lies in a room. Everything works on documents, so placeables on
 * other levels or on scenes not being viewed count too.
 */

/** A tile, light, sound, wall or drawing document. */
export interface PlaceableDoc {
  readonly id: string;
  getFlag(scope: string, key: string): unknown;
  /** Its source data: plain values, levels as a list. */
  toObject(): unknown;
}

interface Collection<T> {
  readonly contents: readonly T[];
}

/** A scene region, as presets read it. */
export interface PresetRegion {
  readonly id: string;
  readonly uuid: string;
  readonly name: string;
  getFlag(scope: string, key: string): unknown;
  /** Its levels; empty means every level. */
  readonly levels?: Iterable<string>;
  /** Foundry's polygon tree of the region's shapes, on the document. */
  readonly polygonTree?: {
    testPoint(point: Point, tolerance?: number): boolean;
  } | null;
}

export interface PresetScene {
  readonly id: string;
  readonly uuid: string;
  readonly name: string;
  readonly regions: Collection<PresetRegion>;
  readonly tiles: Collection<PlaceableDoc>;
  readonly lights: Collection<PlaceableDoc>;
  readonly sounds: Collection<PlaceableDoc>;
  readonly walls: Collection<PlaceableDoc>;
  readonly drawings: Collection<PlaceableDoc>;
}

/** A placeable the GM has selected on the canvas. */
export interface SelectedPlaceable {
  readonly type: PlaceableType;
  readonly doc: PlaceableDoc;
  readonly sceneId: string;
}

/** A placeable a capture takes: its look now, and its tag if it has one. */
export interface Candidate {
  readonly type: PlaceableType;
  readonly doc: PlaceableDoc;
  readonly tag: string | undefined;
  readonly look: Look;
}

/** Whether a world user is a player; unknown ids are not. */
export type IsPlayer = (userId: string) => boolean;

/** The port's player test, bound. */
export function playerTest(port: {
  isPlayer(userId: string): boolean;
}): IsPlayer {
  return (userId) => port.isPlayer(userId);
}

/** Points on a room's edge count as inside, as in Foundry's own tests. */
const EDGE_TOLERANCE = 0.75;

const COLLECTIONS: Readonly<
  Record<PlaceableType, "tiles" | "lights" | "sounds" | "walls" | "drawings">
> = {
  Tile: "tiles",
  AmbientLight: "lights",
  AmbientSound: "sounds",
  Wall: "walls",
  Drawing: "drawings",
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

export function docsOf(
  scene: PresetScene,
  type: PlaceableType,
): readonly PlaceableDoc[] {
  return scene[COLLECTIONS[type]].contents;
}

export function tagOf(doc: PlaceableDoc): string | undefined {
  const tag = doc.getFlag(MODULE_ID, FLAG.tag);
  return isTag(tag) ? tag : undefined;
}

/**
 * Players may draw, and own what they draw, so their drawings could carry
 * any tag: only GMs' placeables take part in presets.
 */
function byPlayer(type: PlaceableType, data: unknown, isPlayer: IsPlayer) {
  const author = isRecord(data) ? data.author : undefined;
  return type === "Drawing" && typeof author === "string" && isPlayer(author);
}

/** The scene's tagged placeables, with their looks now. */
export function placedOn(
  scene: PresetScene,
  isPlayer: IsPlayer,
): readonly Placed[] {
  return PLACEABLE_TYPES.flatMap((type) =>
    docsOf(scene, type).flatMap((doc) => {
      const tag = tagOf(doc);
      if (!tag) return [];
      const data = doc.toObject();
      if (byPlayer(type, data, isPlayer)) return [];
      return [{ id: doc.id, type, tag, look: readLook(type, data) }];
    }),
  );
}

const levelsOf = (data: Readonly<Record<string, unknown>>): string[] =>
  Array.isArray(data.levels)
    ? data.levels.filter((l): l is string => typeof l === "string")
    : [];

/** Walls take part only as doors. */
const isDoor = (data: Readonly<Record<string, unknown>>): boolean =>
  typeof data.door === "number" && data.door > 0;

function candidate(
  type: PlaceableType,
  doc: PlaceableDoc,
  isPlayer: IsPlayer,
): Candidate | undefined {
  const data = doc.toObject();
  if (!isRecord(data) || (type === "Wall" && !isDoor(data))) return undefined;
  if (byPlayer(type, data, isPlayer)) return undefined;
  const look = readLook(type, data);
  return look ? { type, doc, tag: tagOf(doc), look } : undefined;
}

function inRoom(region: PresetRegion, type: PlaceableType, doc: PlaceableDoc) {
  const data = doc.toObject();
  const point = testPoint(type, data);
  if (!point || !isRecord(data)) return false;
  if (!onLevels(levelsOf(data), [...(region.levels ?? [])])) return false;
  return region.polygonTree?.testPoint(point, EDGE_TOLERANCE) === true;
}

/**
 * What a capture takes: the placeables inside the region on its levels,
 * then the GM's selection on the same scene, each once.
 */
export function roomCandidates(
  region: PresetRegion,
  scene: PresetScene,
  selected: readonly SelectedPlaceable[],
  isPlayer: IsPlayer,
): readonly Candidate[] {
  const inside = PLACEABLE_TYPES.flatMap((type) =>
    docsOf(scene, type)
      .filter((doc) => inRoom(region, type, doc))
      .map((doc) => ({ type, doc })),
  );
  const picked = selected
    .filter((s) => s.sceneId === scene.id)
    .map((s) => ({ type: s.type, doc: s.doc }));
  const seen = new Set<string>();
  return [...inside, ...picked].flatMap(({ type, doc }) => {
    const key = `${type}.${doc.id}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const found = candidate(type, doc, isPlayer);
    return found ? [found] : [];
  });
}

export function regionPresets(region: PresetRegion): ReadPresets {
  return readPresets(region.getFlag(MODULE_ID, FLAG.presets));
}

export function regionApplied(region: PresetRegion): PresetState | undefined {
  return readAppliedState(region.getFlag(MODULE_ID, FLAG.presetApplied));
}

/** The scene's regions linked to a facility. */
export function boundRegions(scene: PresetScene): readonly PresetRegion[] {
  return scene.regions.contents.filter(
    (r) => typeof r.getFlag(MODULE_ID, FLAG.room) === "string",
  );
}

/** The regions linked to a facility, on every scene, with the scene's name. */
export function linkedRegions(
  scenes: readonly PresetScene[],
  facilityUuid: string,
): readonly { readonly uuid: string; readonly scene: string }[] {
  return scenes.flatMap((scene) =>
    scene.regions.contents
      .filter((r) => r.getFlag(MODULE_ID, FLAG.room) === facilityUuid)
      .map((r) => ({ uuid: r.uuid, scene: scene.name })),
  );
}
