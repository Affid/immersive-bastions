import { MODULE_ID } from "../constants.ts";
import {
  bannerWords,
  current,
  drawQueue,
  endWords,
  markDrawn,
  markSkipped,
  type DrawEntry,
  type DrawQueue,
} from "../domain/draw-rooms.ts";
import type { HookBus } from "./completions.ts";
import {
  showBanner,
  statusHtml,
  type Banner,
  type BannerHost,
} from "./draw-banner.ts";
import type { FoundryPort } from "./port.ts";

/**
 * Drawing rooms (docs/PLAN-PLAY-FIXES.md 8), GM only: the canvas switches
 * to the Regions layer, a banner names the facility, and the next region
 * the GM draws on that scene gets the facility's name and becomes its
 * room; then the next facility follows. Skip leaves one out; Stop, Esc or
 * viewing another scene ends it, with a notice of what was drawn. Foundry
 * v14 makes a drawn region at once, without its configuration, on the
 * level being viewed (`RegionPalette._getDefaultLevelData`).
 */

/** Hooks, with Foundry's `Hooks.off` to stop listening when it ends. */
export interface DrawHooks extends HookBus {
  off(hook: string, id: number): void;
}

/** The parts of the Regions layer the drawing switches to. */
export interface RegionLayerLike {
  templateMode?: boolean;
  releaseAll?(): unknown;
  activate(options: { readonly tool?: string }): unknown;
}

export interface DrawCanvas {
  readonly ready: boolean;
  readonly scene: {
    readonly id: string;
    readonly name: string;
    readonly levels?: { readonly size: number };
  } | null;
  /** The level the canvas shows (v14). */
  readonly level?: { readonly name: string } | null;
  /** Set while a drag is under way: Esc then cancels Foundry's drawing. */
  readonly currentMouseManager?: unknown;
  readonly regions?: RegionLayerLike;
}

/** Foundry's scene controls: the active control and tool. */
export interface DrawControls {
  readonly control?: { readonly name?: string } | null;
  readonly tool?: { readonly creation?: boolean } | null;
}

export interface KeyPress {
  readonly key: string;
  readonly isComposing?: boolean;
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly metaKey?: boolean;
  readonly shiftKey?: boolean;
  readonly target?: unknown;
  stopPropagation(): void;
  preventDefault(): void;
}

/**
 * What the drawing needs of the module's rules, handed over by the Bastion
 * window's chunk: importing the rule files here would make the bundler
 * split the entry's shared files (docs/PLAN.md 13, item 185).
 */
export interface DrawRules {
  /** The region flag that makes a region a facility's room (`FLAG.room`). */
  readonly roomFlag: string;
  /** Whether a facility still exists. */
  readonly exists: (facilityUuid: string) => boolean;
}

export interface DrawEnv extends DrawRules {
  readonly port: Pick<FoundryPort, "localize" | "notify" | "userId">;
  readonly isGM: () => boolean;
  readonly hooks: DrawHooks;
  readonly canvas: () => DrawCanvas | undefined;
  readonly controls: () => DrawControls | undefined;
  /** Where the banner goes: the top of the canvas's interface. */
  readonly host: () => BannerHost;
  /** Listens to key presses on the page until the returned call. */
  readonly listenKeys: (fn: (event: KeyPress) => void) => () => void;
}

export interface DrawMode {
  /**
   * Starts drawing rooms for these facilities; false if refused. `onEnd`
   * runs once the drawing ends, however it ends.
   */
  start(entries: readonly DrawEntry[], onEnd?: () => void): boolean;
}

/** A region about to be created, as `preCreateRegion` hands it over. */
interface NewRegion {
  readonly parent?: { readonly id?: string } | null;
  getFlag(scope: string, key: string): unknown;
  updateSource(changes: object): unknown;
}

/** The creation's options; hooks may change them (Foundry reads them back). */
interface CreateOptions {
  controlObject?: boolean;
  readonly isUndo?: boolean;
}

interface Session {
  readonly sceneId: string;
  readonly queue: DrawQueue;
  readonly banner: Banner;
  readonly stops: readonly (() => void)[];
  readonly onEnd?: () => void;
}

/** The drawing under way, if any; replaced whole on each change. */
interface Hold {
  readonly get: () => Session | undefined;
  readonly set: (session: Session | undefined) => void;
}

const T = `${MODULE_ID}.draw`;
const TOOL = "rectangle";

/** The queue past facilities deleted since it was made. */
function present(env: DrawEnv, queue: DrawQueue): DrawQueue {
  const entry = current(queue);
  return entry && !env.exists(entry.uuid)
    ? present(env, markSkipped(queue))
    : queue;
}

/** The level drawn on, named only when the scene has several. */
function levelName(canvas: DrawCanvas | undefined): string {
  const many = (canvas?.scene?.levels?.size ?? 0) > 1;
  return many ? (canvas?.level?.name ?? "") : "";
}

function showStatus(env: DrawEnv, session: Session): void {
  const words = bannerWords(session.queue);
  if (!words) return;
  const l = env.port.localize.bind(env.port);
  session.banner.update(
    statusHtml(words, levelName(env.canvas()), l),
    l(`${T}.skipOf`, { name: words.name }),
  );
}

function end(env: DrawEnv, hold: Hold): void {
  const session = hold.get();
  if (!session) return;
  hold.set(undefined);
  for (const stop of session.stops) stop();
  session.banner.remove();
  session.onEnd?.();
  const words = endWords(session.queue);
  const text = words.map((w) => env.port.localize(`${T}.${w.key}`, w.data));
  env.port.notify("info", text.join(" "));
}

/** Goes on to the next facility, or ends when none is left. */
function moveOn(env: DrawEnv, hold: Hold, queue: DrawQueue): void {
  const session = hold.get();
  if (!session) return;
  const next = { ...session, queue: present(env, queue) };
  hold.set(next);
  if (current(next.queue)) showStatus(env, next);
  else end(env, hold);
}

/**
 * `preCreateRegion` on the GM's own client: a region drawn on the canvas
 * (Foundry asks to select it; a paste or an undo doesn't) on the scene,
 * not yet a room, becomes the current facility's.
 */
function bindDrawn(env: DrawEnv, hold: Hold) {
  return (
    region: NewRegion,
    _data: unknown,
    options: CreateOptions,
    userId: string,
  ): void => {
    const session = hold.get();
    if (!session || userId !== env.port.userId()) return;
    if (region.parent?.id !== session.sceneId) return;
    if (options.controlObject !== true || options.isUndo === true) return;
    if (typeof region.getFlag(MODULE_ID, env.roomFlag) === "string") return;
    const queue = present(env, session.queue);
    const entry = current(queue);
    if (!entry) return;
    region.updateSource({
      name: entry.name,
      flags: { [MODULE_ID]: { [env.roomFlag]: entry.uuid } },
    });
    // Not selected: v14 adds the next drawing to a selected region.
    options.controlObject = false;
    moveOn(env, hold, markDrawn(queue));
  };
}

const editable = (target: unknown): boolean => {
  const el = target as
    { tagName?: string; isContentEditable?: boolean } | null | undefined;
  return (
    el?.isContentEditable === true ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName ?? "")
  );
};

/**
 * Esc ends the drawing, and only that: not while typing, with a modifier,
 * or while Foundry cancels a drawing under way with it. The Esc that ends
 * it goes no further, so Foundry doesn't also close windows or open its
 * menu.
 */
function escape(env: DrawEnv, hold: Hold) {
  return (event: KeyPress): void => {
    if (event.key !== "Escape" || event.isComposing === true) return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey)
      return;
    if (editable(event.target) || env.canvas()?.currentMouseManager) return;
    event.stopPropagation();
    event.preventDefault();
    end(env, hold);
  };
}

/** Another scene ends the drawing; another level of it shows its name. */
function canvasDrawn(env: DrawEnv, hold: Hold) {
  return (): void => {
    const session = hold.get();
    if (!session) return;
    if (env.canvas()?.scene?.id === session.sceneId) showStatus(env, session);
    else end(env, hold);
  };
}

/** The Regions layer, with the rectangle unless a region tool is in use. */
function pickTool(env: DrawEnv, layer: RegionLayerLike): void {
  const controls = env.controls();
  const drawing =
    controls?.control?.name === "regions" && controls.tool?.creation === true;
  // Template mode makes measured templates, not rooms.
  if (layer.templateMode) layer.templateMode = false;
  // A selected region would take the drawing as one more shape.
  layer.releaseAll?.();
  layer.activate(drawing ? {} : { tool: TOOL });
}

function listen(env: DrawEnv, hold: Hold): readonly (() => void)[] {
  const on = (hook: string, fn: (...args: never[]) => unknown) => {
    const id = env.hooks.on(hook, fn);
    return () => {
      env.hooks.off(hook, id);
    };
  };
  return [
    on("preCreateRegion", bindDrawn(env, hold)),
    on("canvasReady", canvasDrawn(env, hold)),
    env.listenKeys(escape(env, hold)),
  ];
}

/** Shows the banner, listens and switches the tool, for a queue to draw. */
function begin(
  env: DrawEnv,
  hold: Hold,
  sceneId: string,
  queue: DrawQueue,
  layer: RegionLayerLike,
  onEnd?: () => void,
): void {
  const skip = (): void => {
    const now = hold.get();
    if (now) moveOn(env, hold, markSkipped(now.queue));
  };
  const banner = showBanner(env.host(), env.port.localize.bind(env.port), {
    skip,
    stop: () => {
      end(env, hold);
    },
  });
  const session = {
    sceneId,
    queue,
    banner,
    stops: listen(env, hold),
    ...(onEnd ? { onEnd } : {}),
  };
  hold.set(session);
  pickTool(env, layer);
  showStatus(env, session);
}

export function createDrawMode(env: DrawEnv): DrawMode {
  let session: Session | undefined;
  const hold: Hold = {
    get: () => session,
    set: (next) => {
      session = next;
    },
  };
  return {
    start: (entries, onEnd) => {
      if (!env.isGM()) return false;
      const canvas = env.canvas();
      const scene = canvas?.ready ? canvas.scene : null;
      if (!scene || !canvas?.regions) {
        env.port.notify("warn", env.port.localize(`${T}.noScene`));
        return false;
      }
      end(env, hold);
      const queue = present(env, drawQueue(scene.name, entries));
      if (!current(queue)) return false;
      begin(env, hold, scene.id, queue, canvas.regions, onEnd);
      return true;
    },
  };
}
