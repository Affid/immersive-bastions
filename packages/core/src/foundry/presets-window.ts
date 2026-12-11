import { MODULE_ID } from "../constants.ts";
import { summarize } from "../domain/preset-plan.ts";
import {
  isPresetState,
  PRESET_STATES,
  type PresetState,
} from "../domain/preset-state.ts";
import { busy, type BusyButton } from "./busy.ts";
import type { ApplicationBase } from "./console-window.ts";
import { createFiller } from "./focus-keep.ts";
import { chosenState, showPreset } from "./preset-apply.ts";
import {
  captureState,
  clearState,
  forgetMissing,
  type CaptureResult,
  type PresetEnv,
} from "./preset-capture.ts";
import {
  placedOn,
  playerTest,
  regionApplied,
  regionPresets,
  type PresetRegion,
  type PresetScene,
} from "./preset-docs.ts";
import { presetsHtml, stateLabel, type PresetsView } from "./presets-view.ts";
import { facilityOfRegion, facilityPresetState } from "./rooms.ts";
import { REFRESH_MS, throttle } from "./throttle.ts";

/**
 * The GM's room presets window (docs/PLAN.md 8.8), one per
 * room: capture, show, clear and forget missing for each state. Built in
 * code, like the roster, and redrawn at most once a second.
 */

export interface PresetsWindowDeps {
  readonly env: PresetEnv;
  /** Whether rooms take their presets on their own (setting). */
  readonly automatic: () => boolean;
  /** Foundry's yes/no dialog. */
  readonly confirm: (title: string, text: string) => Promise<boolean>;
}

export interface PresetsWindows {
  open(region: PresetRegion, scene: PresetScene): void;
  /** Draws the open windows again, at most once a second. */
  refresh(): void;
  /** Closes the room's window, as when its region is deleted. */
  close(regionUuid: string): void;
  /** Closes the windows of a deleted scene's rooms. */
  closeScene(sceneId: string): void;
}

interface ControlLike extends BusyButton {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  addEventListener(event: string, fn: () => void): void;
}

interface ContentLike {
  innerHTML: string;
  readonly style: Record<string, string>;
  querySelector(selector: string): unknown;
  querySelectorAll(selector: string): Iterable<ControlLike>;
}

interface ApplicationLike {
  readonly element: { readonly style: Record<string, string> } | null;
  render(options?: object): Promise<unknown>;
  bringToFront?(): void;
  close(): Promise<unknown>;
}

const T = `${MODULE_ID}.presets`;

type Action = "capture" | "show" | "clear" | "forget";

function readView(
  region: PresetRegion,
  scene: PresetScene,
  deps: PresetsWindowDeps,
): PresetsView {
  const { port } = deps.env;
  const facility = facilityOfRegion(region, port);
  const { presets, dropped } = regionPresets(region);
  const placed = placedOn(scene, playerTest(port));
  return {
    room: facility?.name ?? region.name,
    owner: facility?.parent?.name ?? "",
    scene: scene.name,
    now: facility ? facilityPresetState(facility, port) : undefined,
    showing: regionApplied(region),
    automatic: deps.automatic(),
    dropped,
    rows: PRESET_STATES.map((state) => {
      const preset = presets[state];
      return { state, summary: preset ? summarize(preset, placed) : undefined };
    }),
  };
}

/** One room's window: its region and scene, and how to act on them. */
class Room {
  readonly region: PresetRegion;
  readonly scene: PresetScene;
  readonly deps: PresetsWindowDeps;
  /** An action is running; kept here so a redraw doesn't forget it. */
  busy = false;

  constructor(
    region: PresetRegion,
    scene: PresetScene,
    deps: PresetsWindowDeps,
  ) {
    this.region = region;
    this.scene = scene;
    this.deps = deps;
  }

  private l(key: string, data?: Readonly<Record<string, string>>): string {
    return this.deps.env.port.localize(key, data);
  }

  private async confirmed(key: string, state: PresetState): Promise<boolean> {
    const name = stateLabel(state, (k, d) => this.l(k, d));
    return this.deps.confirm(
      this.l(`${T}.confirm.title`),
      this.l(`${T}.confirm.${key}`, { state: name }),
    );
  }

  /** Tells the GM what a capture did, or that it wasn't saved. */
  private told(state: PresetState, result: CaptureResult): void {
    const { port } = this.deps.env;
    const notify = (level: "info" | "warn" | "error", text: string): void => {
      port.notify(level, text);
    };
    const name = stateLabel(state, (k, d) => this.l(k, d));
    const count = Object.values(result.summary.counts).reduce(
      (a, b) => a + b,
      0,
    );
    const data = {
      count: String(count),
      skipped: String(result.skipped),
      state: name,
    };
    if (!result.saved) notify("error", this.l(`${T}.notSaved`, data));
    else if (result.skipped > 0) notify("warn", this.l(`${T}.skipped`, data));
    else notify("info", this.l(`${T}.captured`, data));
  }

  async capture(state: PresetState): Promise<void> {
    const exists = regionPresets(this.region).presets[state] !== undefined;
    if (exists && !(await this.confirmed("replace", state))) return;
    const env = this.deps.env;
    this.told(state, await captureState(this.region, this.scene, state, env));
  }

  /** Reports a failed action: the details to the log, a notice to the GM. */
  failed(error: unknown): void {
    this.deps.env.onError(error);
    this.deps.env.port.notify("error", this.l(`${T}.failed`));
  }

  async act(action: Action, state: PresetState): Promise<void> {
    const { env } = this.deps;
    if (action === "capture") return this.capture(state);
    if (action === "show")
      return showPreset(this.region, this.scene, state, env);
    if (action === "forget")
      return forgetMissing(this.region, this.scene, state, env);
    if (await this.confirmed("clear", state))
      await clearState(this.region, this.scene, state, env);
  }

  async showCurrent(): Promise<void> {
    const state = chosenState(this.region, this.deps.env.port);
    if (!state) {
      this.deps.env.port.notify("warn", this.l(`${T}.nothingToShow`));
      return;
    }
    await showPreset(this.region, this.scene, state, this.deps.env);
  }
}

const ACTIONS: readonly string[] = ["capture", "show", "clear", "forget"];

/** One action at a time, its button off until it is done; redrawn after. */
function wire(content: ContentLike, room: Room, redraw: () => void): void {
  const run = (control: ControlLike, work: () => Promise<void>): void => {
    if (room.busy) return;
    room.busy = true;
    busy(control, work)
      .catch((error: unknown) => {
        room.failed(error);
      })
      .finally(() => {
        room.busy = false;
        redraw();
      });
  };
  for (const control of content.querySelectorAll("[data-ib-preset]")) {
    // Drawn while an action runs: off until the redraw after it.
    if (room.busy) control.disabled = true;
    control.addEventListener("click", () => {
      const { ibPreset: action, ibState: state } = control.dataset;
      if (action === "current") run(control, () => room.showCurrent());
      else if (ACTIONS.includes(action ?? "") && isPresetState(state))
        run(control, () => room.act(action as Action, state));
    });
  }
}

const windowOptions = {
  tag: "section",
  classes: [`${MODULE_ID}-window`, `${MODULE_ID}-presets`, "dnd5e2"],
  window: {
    title: `${T}.title`,
    icon: "fa-solid fa-swatchbook",
    resizable: true,
  },
  position: { width: 600, height: "auto" },
};

type PresetsApp = ApplicationLike & { readonly room: Room };

function presetsAppClass(
  base: ApplicationBase,
  deps: PresetsWindowDeps,
): new (room: Room) => PresetsApp {
  const Base = base as unknown as new (options: object) => ApplicationLike;
  return class ImmersiveBastionsPresets extends Base {
    static DEFAULT_OPTIONS = windowOptions;
    readonly room: Room;
    /** A redraw drawing the same changes nothing (docs/PLAN.md 13, item 354). */
    private readonly filler = createFiller();

    constructor(room: Room) {
      super({ id: `${MODULE_ID}-presets-${room.region.id}` });
      this.room = room;
    }

    get title(): string {
      return deps.env.port.localize(`${T}.title`, {
        room: this.room.region.name,
      });
    }

    _renderHTML(): Promise<unknown> {
      const { region, scene } = this.room;
      const view = readView(region, scene, deps);
      const l = deps.env.port.localize.bind(deps.env.port);
      return Promise.resolve(presetsHtml(view, l));
    }

    _replaceHTML(result: unknown, content: ContentLike): void {
      if (this.element) this.element.style.maxHeight = "calc(100vh - 32px)";
      // After an action, drawn anew: its buttons may have been drawn off.
      const redraw = () => {
        this.filler.forget();
        this.render().catch(deps.env.onError);
      };
      const html = typeof result === "string" ? result : "";
      this.filler.fill(content, html, () => {
        wire(content, this.room, redraw);
      });
    }
  };
}

export function createPresetsWindows(
  base: ApplicationBase,
  deps: PresetsWindowDeps,
): PresetsWindows {
  const PresetsWindow = presetsAppClass(base, deps);
  const apps = new Map<string, PresetsApp>();
  const redraw = throttle(() => {
    for (const app of apps.values()) app.render().catch(deps.env.onError);
  }, REFRESH_MS);
  return {
    open: (region, scene) => {
      const app =
        apps.get(region.uuid) ??
        new PresetsWindow(new Room(region, scene, deps));
      apps.set(region.uuid, app);
      app
        .render({ force: true })
        .then(() => app.bringToFront?.())
        .catch(deps.env.onError);
    },
    refresh: () => {
      if (apps.size > 0) redraw();
    },
    close: (regionUuid) => {
      const app = apps.get(regionUuid);
      if (!app) return;
      apps.delete(regionUuid);
      app.close().catch(deps.env.onError);
    },
    closeScene: (sceneId) => {
      for (const [uuid, app] of [...apps])
        if (app.room.scene.id === sceneId) {
          apps.delete(uuid);
          app.close().catch(deps.env.onError);
        }
    },
  };
}
