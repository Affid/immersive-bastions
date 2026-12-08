import { presetState, type PresetState } from "../domain/preset-state.ts";
import { roomState, type RoomState } from "../domain/room-state.ts";
import { flag, FLAG } from "./flags.ts";
import { roomHold } from "./room-store.ts";
import type { FoundryPort } from "./port.ts";
import {
  isFacility,
  type ActorDocument,
  type FacilityItem,
  type FlagDocument,
  type ItemDocument,
} from "./types.ts";

/** Who sees the rooms on the map (setting). */
export type OverlayVisibility = "gm" | "owners" | "all";

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A scene's levels (Foundry v14), by id. */
export interface SceneLevels {
  readonly size: number;
  get(id: string): { readonly name: string } | undefined;
}

/** A scene region, as far as rooms need it. */
export interface RegionDocument extends FlagDocument {
  /** Hidden from players by the GM. */
  readonly hidden?: boolean;
  /** The levels it is on; none means every level. */
  readonly levels?: ReadonlySet<string>;
  /** On the level the canvas shows (Foundry v14). */
  readonly viewed?: boolean;
  /** Its shapes' bounding box, known without a canvas object. */
  readonly bounds?: Point & { readonly width: number; readonly height: number };
}

export interface SceneDocument {
  readonly id: string;
  readonly uuid: string;
  readonly regions: { readonly contents: readonly RegionDocument[] };
}

export interface RoomModel {
  readonly regionId: string;
  readonly facilityUuid: string;
  readonly facilityName: string;
  readonly ownerName: string;
  readonly state: RoomState;
  readonly visible: boolean;
  /** Where the room is on the map; none off the viewed level. */
  readonly center?: Point;
  /** How wide the room is on the map. */
  readonly width?: number;
}

export interface RoomDeps {
  readonly port: FoundryPort;
  readonly visibility: () => OverlayVisibility;
  readonly isGM: () => boolean;
  readonly isOwner: (actor: ActorDocument) => boolean;
}

export function facilityOfRegion(
  region: Pick<FlagDocument, "getFlag">,
  port: FoundryPort,
): FacilityItem | undefined {
  const uuid = flag(region, FLAG.room);
  if (typeof uuid !== "string") return undefined;
  const found = port.fromUuidSync(uuid) as ItemDocument | undefined;
  return isFacility(found) ? found : undefined;
}

export function facilityRoomState(
  facility: FacilityItem,
  port: FoundryPort,
): RoomState {
  const hold = roomHold(facility, port);
  return roomState({
    built: facility.system.building?.built ?? true,
    disabled: facility.system.disabled,
    awaitingPayment: hold.awaitingPayment || hold.held,
    lockedResults: hold.locked !== undefined,
    progress: facility.system.progress,
  });
}

/** The facility's preset state (docs/PLAN.md 8.8). */
export function facilityPresetState(
  facility: FacilityItem,
  port: FoundryPort,
): PresetState {
  const hold = roomHold(facility, port);
  const { progress, hirelings, type } = facility.system;
  const running = progress.max !== null && progress.max > 0;
  return presetState({
    built: facility.system.building?.built ?? true,
    disabled: facility.system.disabled,
    lockedResults: hold.locked !== undefined,
    awaitingPayment: hold.awaitingPayment || hold.held,
    order: running ? progress.order : "",
    // Only special facilities have staff to miss.
    hirelingSlots: type.value === "special" ? (hirelings?.max ?? 0) : 0,
    hirelings: hirelings?.value.length ?? 0,
  });
}

function canSee(character: ActorDocument | null, deps: RoomDeps): boolean {
  const visibility = deps.visibility();
  if (visibility === "all" || deps.isGM()) return true;
  return (
    visibility === "owners" && character !== null && deps.isOwner(character)
  );
}

/** The rooms of a scene: each region bound to a facility, and its state. */
export function roomModels(
  scene: SceneDocument,
  deps: RoomDeps,
): readonly RoomModel[] {
  return scene.regions.contents.flatMap((region) => {
    const facility = facilityOfRegion(region, deps.port);
    if (!facility) return [];
    // Labels only for the level the canvas shows, as Foundry draws regions.
    const box = region.viewed === true ? region.bounds : undefined;
    return [
      {
        regionId: region.id,
        facilityUuid: facility.uuid,
        facilityName: facility.name,
        ownerName: facility.parent?.name ?? "",
        state: facilityRoomState(facility, deps.port),
        // A region the GM hid stays secret, label and all.
        visible:
          canSee(facility.parent, deps) &&
          (deps.isGM() || region.hidden !== true),
        ...(box
          ? {
              center: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
              width: box.width,
            }
          : {}),
      },
    ];
  });
}
