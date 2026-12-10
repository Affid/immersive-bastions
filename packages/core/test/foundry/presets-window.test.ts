import { describe, expect, it, vi } from "vitest";
import type { PresetEnv } from "../../src/foundry/preset-capture.ts";
import { regionPresets } from "../../src/foundry/preset-docs.ts";
import {
  createPresetsWindows,
  type PresetsWindowDeps,
} from "../../src/foundry/presets-window.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";
import { door, fakeBatch, FakeScene, tile } from "./preset-fakes.ts";

const ROOM = { x: 100, y: 100, width: 200, height: 200 };
const FIRE = "FFFFFFFFFFFFFFFF";

class FakeControl {
  readonly dataset: Record<string, string>;
  disabled = false;
  private click: (() => void) | undefined;
  constructor(dataset: Record<string, string>) {
    this.dataset = dataset;
  }
  addEventListener(event: string, fn: () => void): void {
    if (event === "click") this.click = fn;
  }
  fire(): void {
    this.click?.();
  }
}

/** The drawn HTML's preset buttons, as the window finds them. */
class FakeContent {
  innerHTML = "";
  readonly style: Record<string, string> = {};
  private made: { html: string; controls: FakeControl[] } | undefined;
  querySelector(): null {
    return null;
  }
  /** The same controls until the HTML changes, as in a page. */
  querySelectorAll(): FakeControl[] {
    if (this.made?.html !== this.innerHTML)
      this.made = {
        html: this.innerHTML,
        controls: [
          ...this.innerHTML.matchAll(
            /data-ib-preset="([^"]*)"(?: data-ib-state="([^"]*)")?/g,
          ),
        ].map(
          (m) => new FakeControl({ ibPreset: m[1] ?? "", ibState: m[2] ?? "" }),
        ),
      };
    return this.made.controls;
  }
  button(action: string, state = ""): FakeControl {
    const found = this.querySelectorAll().find(
      (c) => c.dataset.ibPreset === action && c.dataset.ibState === state,
    );
    if (!found) throw new Error(`No button ${action} ${state}`);
    return found;
  }
}

class FakeApplication {
  static instances: FakeApplication[] = [];
  content = new FakeContent();
  element: { style: Record<string, string> } | null = null;
  renders = 0;
  fronted = 0;
  closed = 0;
  constructor() {
    FakeApplication.instances.push(this);
  }
  async render(): Promise<this> {
    this.renders += 1;
    const html = await this._renderHTML();
    this.content = new FakeContent();
    this.element = { style: {} };
    this._replaceHTML(html, this.content);
    return this;
  }
  bringToFront(): void {
    this.fronted += 1;
  }
  close(): Promise<this> {
    this.closed += 1;
    return Promise.resolve(this);
  }
  _renderHTML(): Promise<unknown> {
    return Promise.resolve("");
  }
  _replaceHTML(_result: unknown, _content: FakeContent): void {
    // Replaced by the window.
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(confirm = true) {
  FakeApplication.instances = [];
  const world = fakeWorld();
  const { facility } = characterWithFacility(world, "smithy", {
    progress: { value: 1, max: 7, order: "craft", paid: true },
  });
  world.documents.set(facility.uuid, facility);
  const scene = new FakeScene("s");
  const region = scene.addRegion("room", ROOM, { facilityUuid: facility.uuid });
  const fire = scene.add("Tile", "fire", tile(FIRE, { hidden: false }));
  let next = 0;
  const env: PresetEnv = {
    port: {
      ...world.port,
      randomId: () => `N${String(++next).padStart(15, "0")}`,
    },
    scenes: () => [scene],
    modifyBatch: fakeBatch(),
    selected: () => [],
    onError: vi.fn(),
  };
  const deps: PresetsWindowDeps = {
    env,
    automatic: () => true,
    confirm: vi.fn(() => Promise.resolve(confirm)),
  };
  const windows = createPresetsWindows(FakeApplication, deps);
  windows.open(region, scene);
  return { world, scene, region, fire, env, deps, windows };
}

const app = (): FakeApplication => {
  const found = FakeApplication.instances[0];
  if (!found) throw new Error("No window");
  return found;
};

describe("createPresetsWindows", () => {
  it("opens one window per room, in front", async () => {
    const { region, scene, windows } = setup();
    await flush();

    windows.open(region, scene);
    await flush();

    expect(FakeApplication.instances).toHaveLength(1);
    expect(app().fronted).toBe(2);
    expect(app().content.innerHTML).toContain("presets.states.idle");
  });

  it("captures a state from the room and says so", async () => {
    // Arrange
    const { world, region, env } = setup();
    await flush();

    // Act
    app().content.button("capture", "working").fire();
    await flush();

    // Assert
    expect(env.modifyBatch).toHaveBeenCalledTimes(1);
    expect(regionPresets(region).presets.working).toBeDefined();
    expect(world.notices.at(-1)?.level).toBe("info");
    expect(app().renders).toBe(2);
  });

  it("asks before replacing a capture, and keeps it when told no", async () => {
    // Arrange
    const { scene, region, env, deps } = setup(false);
    await flush();
    app().content.button("capture", "idle").fire();
    await flush();
    scene.add("Wall", "door", door(undefined));

    // Act
    app().content.button("capture", "idle").fire();
    await flush();

    // Assert
    expect(deps.confirm).toHaveBeenCalledTimes(1);
    expect(env.modifyBatch).toHaveBeenCalledTimes(1);
    expect(
      Object.keys(regionPresets(region).presets.idle?.entries ?? {}),
    ).toEqual([FIRE]);
  });

  it("shows a captured state as a preview", async () => {
    const { region, fire } = setup();
    await flush();
    app().content.button("capture", "idle").fire();
    await flush();
    fire.apply({ hidden: true });

    app().content.button("show", "idle").fire();
    await flush();

    expect(fire.data.hidden).toBe(false);
    expect(region.getFlag("immersive-bastions", "presetApplied")).toBe("idle");
  });

  it("clears a state after asking", async () => {
    const { region, deps } = setup();
    await flush();
    app().content.button("capture", "idle").fire();
    await flush();

    app().content.button("clear", "idle").fire();
    await flush();

    expect(deps.confirm).toHaveBeenCalledTimes(1);
    expect(regionPresets(region).presets.idle).toBeUndefined();
  });

  it("forgets placeables that are gone", async () => {
    // Arrange
    const { scene, region } = setup();
    scene.add("Wall", "door", door("DDDDDDDDDDDDDDDD"));
    await flush();
    app().content.button("capture", "idle").fire();
    await flush();
    scene.walls.contents.length = 0;
    await app().render();

    // Act
    app().content.button("forget", "idle").fire();
    await flush();

    // Assert
    expect(
      Object.keys(regionPresets(region).presets.idle?.entries ?? {}),
    ).toEqual([FIRE]);
  });

  it("shows the room's current state, or warns when it has no preset", async () => {
    // Arrange
    const { world, region } = setup();
    await flush();

    // Act: nothing captured yet
    app().content.button("current").fire();
    await flush();

    // Assert
    expect(world.notices.at(-1)?.level).toBe("warn");

    // Act: the craft falls back to working
    app().content.button("capture", "working").fire();
    await flush();
    app().content.button("current").fire();
    await flush();

    // Assert
    expect(region.getFlag("immersive-bastions", "presetApplied")).toBe(
      "working",
    );
  });

  it("ignores buttons naming no known state", async () => {
    const { env } = setup();
    await flush();
    const bogus = new FakeControl({ ibPreset: "capture", ibState: "nope" });
    app().content.querySelectorAll().push(bogus);
    app()._replaceHTML(app().content.innerHTML, app().content);

    bogus.fire();
    await flush();

    expect(env.modifyBatch).not.toHaveBeenCalled();
  });

  it("reports a failed action, to the log and to the GM", async () => {
    const { world, env } = setup();
    vi.mocked(env.modifyBatch).mockRejectedValueOnce(new Error("no"));
    await flush();

    app().content.button("capture", "idle").fire();
    await flush();

    expect(env.onError).toHaveBeenCalledTimes(1);
    expect(world.notices.at(-1)?.level).toBe("error");
  });

  it("tells the GM when a capture wasn't saved, or left placeables out", async () => {
    // Arrange: a batch that does nothing, as when Foundry refuses it
    const { world, scene, env } = setup();
    vi.mocked(env.modifyBatch).mockResolvedValueOnce([]);
    await flush();

    // Act and assert: not saved
    app().content.button("capture", "idle").fire();
    await flush();
    expect(world.notices.at(-1)?.message).toContain("presets.notSaved");

    // Act and assert: over the limit
    for (let i = 0; i < 201; i += 1)
      scene.add("Wall", `w${String(i)}`, door(undefined));
    app().content.button("capture", "idle").fire();
    await flush();
    expect(world.notices.at(-1)?.message).toContain("presets.skipped");
  });

  it("ignores clicks while an action runs, across redraws", async () => {
    // Arrange: a capture that waits
    const { env } = setup();
    let finish: () => void = () => undefined;
    vi.mocked(env.modifyBatch).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => {
            resolve([]);
          };
        }),
    );
    await flush();
    app().content.button("capture", "idle").fire();
    await app().render();

    // Act
    app().content.button("capture", "working").fire();
    finish();
    await flush();

    // Assert
    expect(env.modifyBatch).toHaveBeenCalledTimes(1);
  });

  it("shows the buttons off while an action runs, in a redraw too", async () => {
    // Arrange: a capture that waits
    const { env } = setup();
    let finish: () => void = () => undefined;
    vi.mocked(env.modifyBatch).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => {
            resolve([]);
          };
        }),
    );
    await flush();
    const pressed = app().content.button("capture", "idle");

    // Act
    pressed.fire();
    const whileRunning = pressed.disabled;
    await app().render();
    const redrawn = app().content.button("show", "working").disabled;
    finish();
    await flush();
    await flush();

    // Assert
    expect(whileRunning).toBe(true);
    expect(redrawn).toBe(true);
    expect(app().content.button("capture", "idle").disabled).toBe(false);
  });

  it("draws open windows again, and closes a room's window", async () => {
    const { region, windows } = setup();
    await flush();

    windows.refresh();
    await flush();
    windows.close(region.uuid);
    windows.close("Scene.x.Region.none");

    expect(app().renders).toBe(2);
    expect(app().closed).toBe(1);
  });

  it("closes the windows of a deleted scene", async () => {
    const { windows } = setup();
    await flush();

    windows.closeScene("other");
    windows.closeScene("s");

    expect(app().closed).toBe(1);
  });
});
