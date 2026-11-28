import type { PlaceableType } from "../domain/room-geometry.ts";
import type {
  PlaceableDoc,
  PresetScene,
  SelectedPlaceable,
} from "./preset-docs.ts";
import type { PresetSource } from "./presets.ts";

/** Room presets over the running Foundry: scenes, batches, the selection. */

/** The canvas layer of each placeable type, as in `CONFIG.Canvas.layers`. */
const LAYERS: readonly (readonly [PlaceableType, string])[] = [
  ["Tile", "tiles"],
  ["AmbientLight", "lighting"],
  ["AmbientSound", "sounds"],
  ["Wall", "walls"],
  ["Drawing", "drawings"],
];

interface LiveCanvas {
  readonly ready?: boolean;
  readonly scene?: { readonly id: string } | null;
  readonly [layer: string]: unknown;
}

interface LivePresetGlobals {
  readonly game: { readonly scenes: { readonly contents: PresetScene[] } };
  readonly foundry: {
    readonly documents: {
      modifyBatch(operations: readonly object[]): Promise<unknown>;
    };
  };
  readonly canvas?: LiveCanvas;
}

function controlled(
  canvas: LiveCanvas,
  layer: string,
): readonly PlaceableDoc[] {
  const found = canvas[layer] as
    { controlled?: readonly { document?: PlaceableDoc }[] } | undefined;
  return (found?.controlled ?? []).flatMap((o) =>
    o.document ? [o.document] : [],
  );
}

function selection(
  canvas: LiveCanvas | undefined,
): readonly SelectedPlaceable[] {
  const sceneId = canvas?.scene?.id;
  if (!canvas?.ready || !sceneId) return [];
  return LAYERS.flatMap(([type, layer]) =>
    controlled(canvas, layer).map((doc) => ({ type, doc, sceneId })),
  );
}

export function livePresetSource(): PresetSource {
  const g = globalThis as unknown as LivePresetGlobals;
  return {
    scenes: () => g.game.scenes.contents,
    modifyBatch: (operations) => g.foundry.documents.modifyBatch(operations),
    selected: () => selection(g.canvas),
  };
}
