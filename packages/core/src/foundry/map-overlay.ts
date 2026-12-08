import { MODULE_ID } from "../constants.ts";
import type { RoomStatus } from "../domain/room-state.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import { flag, FLAG } from "./flags.ts";
import {
  roomModels,
  type RoomDeps,
  type RoomModel,
  type SceneDocument,
} from "./rooms.ts";
import type { FacilityItem, ItemDocument } from "./types.ts";

/** The parts of PIXI the overlay draws with (Foundry's global PIXI). */
interface PixiObject {
  name?: string | null;
  zIndex?: number;
  x: number;
  y: number;
  eventMode?: string;
  cursor?: string;
  addChild(...children: PixiObject[]): unknown;
  removeChild?(child: PixiObject): unknown;
  getChildByName?(name: string): PixiObject | null;
  destroy?(options?: object): void;
  on?(event: string, fn: () => void): unknown;
}

interface PixiGraphics extends PixiObject {
  beginFill(color: number, alpha?: number): PixiGraphics;
  drawRoundedRect(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): PixiGraphics;
  endFill(): PixiGraphics;
}

interface Pixi {
  Container: new () => PixiObject;
  Graphics: new () => PixiGraphics;
  Text: new (
    text: string,
    style?: object,
  ) => PixiObject & { width: number; height: number };
}

export interface CanvasLike {
  readonly ready: boolean;
  readonly scene: SceneDocument | null;
  readonly interface: PixiObject | null;
}

export interface OverlayDeps extends RoomDeps {
  readonly canvas: () => CanvasLike | undefined;
  readonly pixi: () => Pixi | undefined;
  readonly onError: (error: unknown) => void;
  /** The Bastion window at a room's card, for a room with no storage yet. */
  readonly openBastion?: (
    characterUuid: string,
    tab?: string,
    facilityId?: string,
  ) => unknown;
}

const LAYER = `${MODULE_ID}-rooms`;
const LAYER_Z = 1050;
/** A label is as wide as its room, within these bounds. */
const MAX_WIDTH = 220;
const MIN_WIDTH = 120;
const BAR = 6;

/** One colour per status, with an icon-like prefix so colour isn't the only cue. */
const STATUS: Readonly<
  Record<RoomStatus, { readonly color: number; readonly mark: string }>
> = {
  working: { color: 0x2e7d32, mark: "▶" },
  idle: { color: 0x546e7a, mark: "○" },
  awaiting: { color: 0xef6c00, mark: "$" },
  locked: { color: 0x6a1b9a, mark: "■" },
  disabled: { color: 0xc62828, mark: "✖" },
  unbuilt: { color: 0x795548, mark: "⚒" },
};

/** The symbol shown with a status, so colour is never the only cue. */
export function statusMark(status: RoomStatus): string {
  return STATUS[status].mark;
}

/** Longest facility name on a label; owners can rename facilities freely. */
const MAX_NAME = 60;

function shortName(name: string): string {
  // eslint-disable-next-line no-control-regex -- strip control characters
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return clean.length > MAX_NAME
    ? `${clean.slice(0, MAX_NAME - 1)}\u2026`
    : clean;
}

/** The text on a room's label. */
export function roomLabel(
  room: RoomModel,
  localize: (key: string, data?: Record<string, string>) => string,
): string {
  const { status, order, daysLeft } = room.state;
  const what = localize(`${MODULE_ID}.rooms.status.${status}`, {
    order: order ? localize(`DND5E.FACILITY.Orders.${order}.present`) : "",
    days: String(daysLeft),
  });
  return `${STATUS[status].mark} ${shortName(room.facilityName)}: ${what}`;
}

/**
 * A label's click: the room's storage, or, for a room that never had a
 * delivery (a Bedroom has none), its card in the Bastion window.
 */
function openRoom(facilityUuid: string, deps: OverlayDeps): void {
  const facility = deps.port.fromUuidSync(facilityUuid) as
    FacilityItem | undefined;
  const character = facility?.parent;
  // Storage opens for its owner or a GM, whoever can see the label.
  if (!character || !(deps.isGM() || deps.isOwner(character))) return;
  const bastion = findBastionActor(character, deps.port);
  const container = bastion?.items.find(
    (i) => flag(i, FLAG.facility) === facilityUuid,
  ) as
    | (ItemDocument & { sheet?: { render(force: boolean): unknown } })
    | undefined;
  if (container?.sheet) container.sheet.render(true);
  else deps.openBastion?.(character.uuid, "facilities", facility.id);
}

function drawRoom(
  pixi: Pixi,
  room: RoomModel,
  center: { x: number; y: number },
  deps: OverlayDeps,
): PixiObject {
  const box = new pixi.Container();
  const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, room.width ?? 0));
  const text = new pixi.Text(
    roomLabel(room, (k, d) => deps.port.localize(k, d)),
    {
      fontSize: 16,
      fill: 0xffffff,
      wordWrap: true,
      breakWords: true,
      wordWrapWidth: width - 12,
    },
  );
  const height = text.height + 12 + BAR;
  const back = new pixi.Graphics();
  back
    .beginFill(0x000000, 0.65)
    .drawRoundedRect(0, 0, width, height, 6)
    .endFill();
  const bar = new pixi.Graphics();
  bar
    .beginFill(STATUS[room.state.status].color, 1)
    .drawRoundedRect(
      6,
      height - BAR - 4,
      Math.max(BAR, (width - 12) * room.state.fraction),
      BAR,
      3,
    )
    .endFill();
  text.x = 6;
  text.y = 4;
  box.addChild(back, bar, text);
  box.x = center.x - width / 2;
  box.y = center.y - height / 2;
  box.eventMode = "static";
  box.cursor = "pointer";
  box.on?.("pointertap", () => {
    openRoom(room.facilityUuid, deps);
  });
  return box;
}

/** Draws every visible room of the viewed scene again. */
export function drawRooms(deps: OverlayDeps): void {
  const canvas = deps.canvas();
  const pixi = deps.pixi();
  if (!canvas?.ready || !canvas.scene || !canvas.interface || !pixi) return;
  const old = canvas.interface.getChildByName?.(LAYER);
  if (old) {
    canvas.interface.removeChild?.(old);
    old.destroy?.({ children: true });
  }
  const layer = new pixi.Container();
  layer.name = LAYER;
  // Above every interaction layer (controls are 1000), so tokens and
  // regions don't hide the labels or take their clicks.
  layer.zIndex = LAYER_Z;
  for (const room of roomModels(canvas.scene, deps))
    if (room.visible && room.center)
      layer.addChild(drawRoom(pixi, room, room.center, deps));
  canvas.interface.addChild(layer);
}

type Changes = Readonly<Record<string, unknown>> & {
  readonly system?: Readonly<Record<string, unknown>>;
  readonly flags?: Readonly<Record<string, unknown>>;
};

const ROOM_FIELDS = ["progress", "disabled", "building"];

/** Only changes that alter what a label shows. */
function facilityChanged(item: ItemDocument, changes: Changes): boolean {
  if (item.type !== "facility") return false;
  if ("name" in changes || changes.flags?.[MODULE_ID] !== undefined)
    return true;
  return ROOM_FIELDS.some((field) => changes.system?.[field] !== undefined);
}

function actorChanged(changes: Changes): boolean {
  return (
    "name" in changes ||
    "ownership" in changes ||
    changes.flags?.[MODULE_ID] !== undefined
  );
}

/**
 * Labels on the map for rooms bound to facilities: what each is doing,
 * how far along, and what holds it up. Clicking one opens its storage.
 */
export function installMapOverlay(hooks: HookBus, deps: OverlayDeps): void {
  let pending: ReturnType<typeof setTimeout> | undefined;
  const redraw = (): void => {
    if (pending) clearTimeout(pending);
    pending = setTimeout(() => {
      pending = undefined;
      try {
        drawRooms(deps);
      } catch (error: unknown) {
        deps.onError(error);
      }
    }, 50);
  };
  // Foundry v14 draws a region's object only while its level is viewed,
  // and may draw it after the canvas is ready.
  for (const hook of [
    "canvasReady",
    "createRegion",
    "updateRegion",
    "deleteRegion",
    "drawRegion",
    "destroyRegion",
  ])
    hooks.on(hook, redraw);
  hooks.on("createItem", (item: ItemDocument) => {
    if (item.type === "facility") redraw();
  });
  hooks.on("deleteItem", (item: ItemDocument) => {
    if (item.type === "facility") redraw();
  });
  hooks.on("updateItem", (item: ItemDocument, changes: Changes) => {
    if (facilityChanged(item, changes)) redraw();
  });
  hooks.on("updateActor", (_actor: unknown, changes: Changes) => {
    if (actorChanged(changes)) redraw();
  });
  hooks.on("updateSetting", (setting: { key?: string }) => {
    if (setting.key?.startsWith(`${MODULE_ID}.`)) redraw();
  });
}
