import { MODULE_ID } from "../constants.ts";
import {
  placeWords,
  undrawn,
  undrawnWords,
  type ViewedScene,
} from "../domain/draw-place.ts";
import type { DrawEntry } from "../domain/draw-rooms.ts";
import { drawLineHtml } from "./room-draw-view.ts";
import type { Redraws } from "./turn-panel.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * Drawing rooms from the Facilities tab (docs/PLAN-PLAY-FIXES.md 8), GM
 * only: where each facility is on the map, "Draw on map" on its card and
 * "Draw rooms on this scene" in the slot bar, which hand the facilities to
 * the drawing mode.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface DrawDeps {
  readonly isGM: () => boolean;
  /** The scenes' regions linked to a facility. */
  readonly boundRegions: (
    facilityUuid: string,
  ) => readonly { readonly uuid: string; readonly scene: string }[];
  /** The scene this client views, with the facilities drawn on it. */
  readonly viewedScene?: () => ViewedScene | undefined;
  /** Draws rooms for these facilities on the viewed scene. */
  readonly drawRooms?: (
    entries: readonly DrawEntry[],
    window?: DrawWindow,
  ) => void;
}

/** The window drawing starts from: minimised while the GM draws. */
export interface DrawWindow extends Redraws {
  minimize?(): unknown;
  maximize?(): unknown;
}

const T = `${MODULE_ID}.draw`;

function entries(character: ActorDocument): readonly DrawEntry[] {
  return character.items
    .filter(isFacility)
    .map((f) => ({ uuid: f.uuid, name: f.name }));
}

/** The card's regions and, for the GM, where it is and Draw on map. */
export function regionFields(
  facility: FacilityItem,
  deps: DrawDeps,
  l: Localize,
): {
  readonly regions: ReturnType<DrawDeps["boundRegions"]>;
  readonly map?: string;
  readonly draw?: boolean;
} {
  const regions = deps.boundRegions(facility.uuid);
  if (!deps.isGM()) return { regions };
  const viewed = deps.viewedScene?.();
  const words = placeWords(
    regions.map((r) => r.scene),
    viewed && { name: viewed.name, here: viewed.bound.has(facility.uuid) },
  );
  return {
    regions,
    map: l(`${T}.${words.key}`, words.data),
    ...(viewed && deps.drawRooms ? { draw: true } : {}),
  };
}

/** The GM's line in the slot bar; nothing for players or no facility. */
export function drawLine(
  character: ActorDocument,
  deps: DrawDeps,
  l: Localize,
): string {
  if (!deps.isGM() || !deps.drawRooms) return "";
  const all = entries(character);
  if (all.length === 0) return "";
  const viewed = deps.viewedScene?.();
  const words =
    viewed &&
    undrawnWords(viewed.name, undrawn(all, viewed.bound).length, all.length);
  return drawLineHtml(words, l);
}

/** The facilities a Draw button asks for: its card's, or all not drawn. */
function asked(
  character: ActorDocument,
  data: DOMStringMap,
  deps: DrawDeps,
): readonly DrawEntry[] {
  const id = data.ibRoomDraw;
  if (id === undefined)
    return undrawn(
      entries(character),
      deps.viewedScene?.()?.bound ?? new Set(),
    );
  const facility = character.items.get(id);
  return isFacility(facility)
    ? [{ uuid: facility.uuid, name: facility.name }]
    : [];
}

export function wireDraw(
  panel: Element,
  character: ActorDocument,
  deps: DrawDeps,
  window?: DrawWindow,
): void {
  panel.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest<HTMLElement>(
      "[data-ib-room-draw], [data-ib-room-draw-all]",
    );
    if (!button || !deps.isGM()) return;
    const facilities = asked(character, button.dataset, deps);
    if (facilities.length > 0) deps.drawRooms?.(facilities, window);
  });
}
