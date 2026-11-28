import { vi } from "vitest";
import type { PlaceableType } from "../../src/domain/room-geometry.ts";
import type {
  PlaceableDoc,
  PresetRegion,
  PresetScene,
} from "../../src/foundry/preset-docs.ts";
import { isDeletion } from "../deletion-stand-in.ts";

/**
 * A scene for preset tests: placeables with their data and flags, regions
 * that are rectangles, and a `modifyBatch` that applies dotted updates the
 * way Foundry does (a key whose value is the deletion marker goes) and
 * records the operations.
 */

export const M = "immersive-bastions";

type Data = Record<string, unknown>;

function setPath(target: Data, path: string, value: unknown): void {
  const keys = path.split(".");
  const last = keys.pop() ?? "";
  let node = target;
  for (const key of keys) {
    if (typeof node[key] !== "object" || node[key] === null) node[key] = {};
    node = node[key] as Data;
  }
  if (isDeletion(value)) Reflect.deleteProperty(node, last);
  else if (last.startsWith("-=")) Reflect.deleteProperty(node, last.slice(2));
  else node[last] = structuredClone(value);
}

function getPath(data: unknown, path: string): unknown {
  let node = data;
  for (const key of path.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Data)[key];
  }
  return node;
}

export class FakePlaceable implements PlaceableDoc {
  readonly id: string;
  data: Data;

  constructor(id: string, data: Data) {
    this.id = id;
    this.data = structuredClone({ flags: {}, ...data });
  }

  getFlag(scope: string, key: string): unknown {
    return getPath(this.data.flags, `${scope}.${key}`);
  }

  toObject(): Data {
    return structuredClone({ _id: this.id, ...this.data });
  }

  apply(update: Data): void {
    for (const [path, value] of Object.entries(update))
      if (path !== "_id") setPath(this.data, path, value);
  }
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export class FakeRegion extends FakePlaceable implements PresetRegion {
  readonly uuid: string;
  readonly name: string;
  readonly levels: Set<string>;
  readonly polygonTree: { testPoint(p: { x: number; y: number }): boolean };

  constructor(
    sceneId: string,
    id: string,
    rect: Rect,
    flags: Data = {},
    levels: readonly string[] = [],
  ) {
    super(id, { flags: { [M]: flags } });
    this.uuid = `Scene.${sceneId}.Region.${id}`;
    this.name = id;
    this.levels = new Set(levels);
    this.polygonTree = {
      testPoint: (p) =>
        p.x >= rect.x &&
        p.x <= rect.x + rect.width &&
        p.y >= rect.y &&
        p.y <= rect.y + rect.height,
    };
  }
}

const COLLECTION: Readonly<Record<string, keyof FakeSceneCollections>> = {
  Tile: "tiles",
  AmbientLight: "lights",
  AmbientSound: "sounds",
  Wall: "walls",
  Drawing: "drawings",
  Region: "regions",
};

interface FakeSceneCollections {
  regions: { contents: FakeRegion[] };
  tiles: { contents: FakePlaceable[] };
  lights: { contents: FakePlaceable[] };
  sounds: { contents: FakePlaceable[] };
  walls: { contents: FakePlaceable[] };
  drawings: { contents: FakePlaceable[] };
}

export class FakeScene implements PresetScene, FakeSceneCollections {
  readonly id: string;
  readonly uuid: string;
  readonly name: string;
  regions = { contents: [] as FakeRegion[] };
  tiles = { contents: [] as FakePlaceable[] };
  lights = { contents: [] as FakePlaceable[] };
  sounds = { contents: [] as FakePlaceable[] };
  walls = { contents: [] as FakePlaceable[] };
  drawings = { contents: [] as FakePlaceable[] };

  constructor(id: string) {
    this.id = id;
    this.uuid = `Scene.${id}`;
    this.name = id;
  }

  add(type: PlaceableType, id: string, data: Data): FakePlaceable {
    const doc = new FakePlaceable(id, data);
    this[
      COLLECTION[type] as Exclude<keyof FakeSceneCollections, "regions">
    ].contents.push(doc);
    return doc;
  }

  addRegion(id: string, rect: Rect, flags: Data = {}, levels: string[] = []) {
    const region = new FakeRegion(this.id, id, rect, flags, levels);
    this.regions.contents.push(region);
    return region;
  }

  find(documentName: string, id: string): FakePlaceable | undefined {
    const key = COLLECTION[documentName];
    return key
      ? (this[key].contents as FakePlaceable[]).find((d) => d.id === id)
      : undefined;
  }
}

export interface BatchOperation {
  readonly action: string;
  readonly documentName: string;
  readonly parent: FakeScene;
  readonly updates: readonly Data[];
  readonly isUndo?: boolean;
}

/** A modifyBatch over the fake scenes; its calls hold the operations. */
export function fakeBatch() {
  return vi.fn((operations: readonly object[]) => {
    for (const op of operations as readonly BatchOperation[])
      for (const update of op.updates)
        op.parent.find(op.documentName, update._id as string)?.apply(update);
    return Promise.resolve([]);
  });
}

export const tile = (tag: string | undefined, data: Data = {}): Data => ({
  x: 150,
  y: 150,
  width: 100,
  height: 100,
  rotation: 0,
  hidden: false,
  alpha: 1,
  texture: { src: "hot.webp", anchorX: 0.5, anchorY: 0.5 },
  levels: [],
  flags: tag ? { [M]: { tag } } : {},
  ...data,
});

export const door = (tag: string | undefined, data: Data = {}): Data => ({
  c: [100, 120, 100, 180],
  door: 1,
  ds: 0,
  levels: [],
  flags: tag ? { [M]: { tag } } : {},
  ...data,
});
