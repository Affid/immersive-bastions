import type { ViewedScene } from "../domain/draw-place.ts";
import type { DrawEntry } from "../domain/draw-rooms.ts";
import type { HookBus } from "./completions.ts";
import type { DrawEnv, DrawMode } from "./draw-mode.ts";
import type { MakeDrawMode } from "./draw-rooms.ts";
import { flag, FLAG } from "./flags.ts";
import { lazyUse, loadFailure } from "./lazy-load.ts";
import type { FoundryPort } from "./port.ts";
import type { DrawWindow } from "./room-draw.ts";
import { isFacility, type FlagDocument, type ItemDocument } from "./types.ts";

/**
 * What the Facilities tab needs of the running Foundry to draw rooms
 * (docs/PLAN-PLAY-FIXES.md 8): the scene this client views, the drawing
 * mode from a chunk of its own, loaded on the first press, and redraws as
 * rooms are drawn.
 */

interface LiveScene {
  readonly name: string;
  readonly regions: {
    readonly contents: readonly Pick<FlagDocument, "getFlag">[];
  };
}

/** The scene the canvas shows, with the facilities that have a room on it. */
export function liveViewedScene(): ViewedScene | undefined {
  const g = globalThis as unknown as {
    readonly canvas?: {
      readonly ready?: boolean;
      readonly scene?: LiveScene | null;
    };
  };
  const scene = g.canvas?.ready ? g.canvas.scene : null;
  if (!scene) return undefined;
  const bound = scene.regions.contents.flatMap((region) => {
    const uuid = flag(region, FLAG.room);
    return typeof uuid === "string" ? [uuid] : [];
  });
  return { name: scene.name, bound: new Set(bound) };
}

type DrawDeps = Pick<DrawEnv, "isGM"> & {
  readonly port: DrawEnv["port"] &
    Pick<FoundryPort, "fromUuidSync"> &
    Parameters<typeof loadFailure>[0];
  readonly onError: (error: unknown) => void;
};

/**
 * Draws rooms for the facilities: the mode's chunk loads on the first
 * press; one mode serves every Bastion window, so one drawing runs at a
 * time.
 */
export function drawRoomsLoader(
  deps: DrawDeps,
  load: () => Promise<MakeDrawMode> = async () =>
    (await import("./draw-rooms.ts")).makeDrawMode,
): (facilities: readonly DrawEntry[], window?: DrawWindow) => void {
  let mode: DrawMode | undefined;
  const use = lazyUse(load, loadFailure(deps.port, deps.onError), deps.onError);
  return (facilities, window) => {
    use((make) => {
      mode ??= make({
        port: deps.port,
        isGM: deps.isGM,
        roomFlag: FLAG.room,
        exists: (uuid) =>
          isFacility(deps.port.fromUuidSync(uuid) as ItemDocument | undefined),
      });
      // The window would cover the map: minimised until the drawing ends.
      const restore = (): void => void window?.maximize?.();
      if (mode.start(facilities, restore)) void window?.minimize?.();
    });
  };
}

/** Rooms drawn, changed or removed, and another scene or level shown. */
const ROOM_HOOKS: readonly string[] = [
  "createRegion",
  "updateRegion",
  "deleteRegion",
  "canvasReady",
];

/** Redraws the Bastion windows on those, so the map lines stay current. */
export function watchRooms(
  hooks: HookBus | undefined,
  refresh: () => void,
): void {
  for (const hook of ROOM_HOOKS) hooks?.on(hook, refresh);
}
