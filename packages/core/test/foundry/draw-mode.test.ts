import { describe, expect, it, vi } from "vitest";
import type { BannerElement } from "../../src/foundry/draw-banner.ts";
import {
  createDrawMode,
  type DrawCanvas,
  type DrawEnv,
  type KeyPress,
} from "../../src/foundry/draw-mode.ts";

const M = "immersive-bastions";
const D = `${M}.draw`;
const SMITHY = { uuid: "Actor.a.Item.s", name: "Smithy" };
const LIBRARY = { uuid: "Actor.a.Item.l", name: "Library" };
const BEDROOM = { uuid: "Actor.a.Item.b", name: "Bedroom" };

/** A banner element that keeps what is written into its parts. */
function fakeBanner() {
  const parts: Record<string, { innerHTML: string; label: string }> = {};
  const clicks: ((event: { target: unknown }) => void)[] = [];
  const el: BannerElement & { removed: boolean } = {
    className: "",
    innerHTML: "",
    removed: false,
    setAttribute: () => undefined,
    querySelector: (selector) => {
      const part = (parts[selector] ??= { innerHTML: "", label: "" });
      return {
        ...el,
        get innerHTML() {
          return part.innerHTML;
        },
        set innerHTML(html: string) {
          part.innerHTML = html;
        },
        setAttribute: (_name: string, value: string) => {
          part.label = value;
        },
      };
    },
    addEventListener: (_type, fn) => {
      clicks.push(fn);
    },
    remove: () => {
      el.removed = true;
    },
  };
  const press = (action: string) => {
    for (const fn of clicks)
      fn({ target: { closest: () => ({ dataset: { ibDraw: action } }) } });
  };
  const status = () => parts["[data-ib-draw-status]"]?.innerHTML ?? "";
  const skipLabel = () => parts['[data-ib-draw="skip"]']?.label ?? "";
  return { el, press, status, skipLabel };
}

interface Options {
  readonly isGM?: boolean;
  readonly levels?: number;
  readonly tool?: { control: string; creation: boolean };
  readonly gone?: readonly string[];
}

function setup(options: Options = {}) {
  const handlers = new Map<string, (...args: never[]) => unknown>();
  const offs: string[] = [];
  const notices: { level: string; message: string }[] = [];
  const banner = fakeBanner();
  const keys: { fn?: (event: KeyPress) => void; removed: boolean } = {
    removed: false,
  };
  const regions = {
    templateMode: true,
    releaseAll: vi.fn(),
    activate: vi.fn(),
  };
  const canvas: { -readonly [K in keyof DrawCanvas]: DrawCanvas[K] } = {
    ready: true,
    scene: { id: "keep", name: "Keep", levels: { size: options.levels ?? 1 } },
    level: { name: "Ground" },
    regions,
  };
  const gone = new Set(options.gone ?? []);
  const env: DrawEnv = {
    port: {
      localize: (key, data) => (data ? `${key}${JSON.stringify(data)}` : key),
      notify: (level, message) => notices.push({ level, message }),
      userId: () => "gm1",
    },
    roomFlag: "facilityUuid",
    exists: (uuid) => !gone.has(uuid),
    isGM: () => options.isGM ?? true,
    hooks: {
      on: (hook, fn) => {
        handlers.set(hook, fn);
        return handlers.size;
      },
      off: (hook) => {
        offs.push(hook);
        handlers.delete(hook);
      },
    },
    canvas: () => canvas,
    controls: () =>
      options.tool
        ? {
            control: { name: options.tool.control },
            tool: { creation: options.tool.creation },
          }
        : undefined,
    host: () => ({
      ownerDocument: { createElement: () => banner.el },
      prepend: () => undefined,
    }),
    listenKeys: (fn) => {
      keys.fn = fn;
      return () => {
        keys.removed = true;
      };
    },
  };
  const call = (hook: string, ...args: unknown[]) =>
    (handlers.get(hook) as ((...a: unknown[]) => unknown) | undefined)?.(
      ...args,
    );
  return { env, call, handlers, offs, notices, banner, keys, regions, canvas };
}

/** A region being created, and what the drawing writes into it. */
function newRegion(scene = "keep", bound?: string) {
  const written: object[] = [];
  return {
    written,
    region: {
      parent: { id: scene },
      getFlag: (scope: string, key: string) =>
        scope === M && key === "facilityUuid" ? bound : undefined,
      updateSource: (changes: object) => written.push(changes),
    },
  };
}

const drawn = () => ({ controlObject: true });

function key(name: string, extra: Partial<KeyPress> = {}) {
  const event = {
    key: name,
    stopPropagation: vi.fn(),
    preventDefault: vi.fn(),
    ...extra,
  };
  return event;
}

describe("createDrawMode", () => {
  it("refuses players, and says to view a scene when none is", () => {
    // Arrange
    const player = setup({ isGM: false });
    const gm = setup();
    gm.canvas.scene = null;

    // Act
    const asPlayer = createDrawMode(player.env).start([SMITHY]);
    const noScene = createDrawMode(gm.env).start([SMITHY]);

    // Assert
    expect(asPlayer).toBe(false);
    expect(noScene).toBe(false);
    expect(gm.notices).toEqual([{ level: "warn", message: `${D}.noScene` }]);
    expect(gm.handlers.size).toBe(0);
  });

  it("does nothing with no facility to draw", () => {
    const { env, handlers } = setup();

    expect(createDrawMode(env).start([])).toBe(false);
    expect(handlers.size).toBe(0);
  });

  it("switches to the Regions layer's rectangle tool and shows the first facility", () => {
    // Arrange
    const { env, regions, banner, handlers, keys } = setup();

    // Act
    const started = createDrawMode(env).start([SMITHY, LIBRARY]);

    // Assert
    expect(started).toBe(true);
    expect(regions.templateMode).toBe(false);
    expect(regions.releaseAll).toHaveBeenCalled();
    expect(regions.activate).toHaveBeenCalledWith({ tool: "rectangle" });
    expect(banner.status()).toContain("Smithy");
    expect(banner.status()).toContain(
      "{&quot;at&quot;:&quot;1&quot;,&quot;total&quot;:&quot;2&quot;}",
    );
    expect(banner.skipLabel()).toBe(`${D}.skipOf{"name":"Smithy"}`);
    expect([...handlers.keys()]).toEqual(["preCreateRegion", "canvasReady"]);
    expect(keys.fn).toBeDefined();
  });

  it("keeps a region tool the GM already draws with", () => {
    // Arrange
    const { env, regions } = setup({
      tool: { control: "regions", creation: true },
    });

    // Act
    createDrawMode(env).start([SMITHY]);

    // Assert
    expect(regions.activate).toHaveBeenCalledWith({});
  });

  it("names the level drawn on when the scene has several", () => {
    const { env, banner } = setup({ levels: 2 });

    createDrawMode(env).start([SMITHY]);

    expect(banner.status()).toContain("{&quot;level&quot;:&quot;Ground&quot;}");
  });

  it("gives the GM's drawn region the facility's name and room, then moves on", () => {
    // Arrange
    const { env, call, banner } = setup();
    createDrawMode(env).start([SMITHY, LIBRARY]);
    const { region, written } = newRegion();
    const options = drawn();

    // Act
    call("preCreateRegion", region, {}, options, "gm1");

    // Assert
    expect(written).toEqual([
      { name: "Smithy", flags: { [M]: { facilityUuid: SMITHY.uuid } } },
    ]);
    expect(options.controlObject).toBe(false);
    expect(banner.status()).toContain("Library");
  });

  it("leaves alone regions others make, pastes, undos and rooms already bound", () => {
    // Arrange
    const { env, call, banner } = setup();
    createDrawMode(env).start([SMITHY]);
    const cases = [
      [newRegion(), drawn(), "player1"],
      [newRegion("cellar"), drawn(), "gm1"],
      [newRegion(), {}, "gm1"],
      [newRegion(), { controlObject: true, isUndo: true }, "gm1"],
      [newRegion("keep", BEDROOM.uuid), drawn(), "gm1"],
    ] as const;

    // Act
    for (const [made, options, user] of cases)
      call("preCreateRegion", made.region, {}, options, user);

    // Assert
    expect(cases.flatMap(([made]) => made.written)).toEqual([]);
    expect(banner.status()).toContain("Smithy");
  });

  it("ends after the last room with a notice of what was drawn", () => {
    // Arrange
    const { env, call, notices, banner, keys, offs, handlers } = setup();
    createDrawMode(env).start([SMITHY, LIBRARY]);

    // Act
    call("preCreateRegion", newRegion().region, {}, drawn(), "gm1");
    call("preCreateRegion", newRegion().region, {}, drawn(), "gm1");

    // Assert
    expect(notices).toEqual([
      {
        level: "info",
        message: `${D}.drawnMany{"scene":"Keep","count":"2","names":"Smithy, Library"}`,
      },
    ]);
    expect(banner.el.removed).toBe(true);
    expect(keys.removed).toBe(true);
    expect(offs).toEqual(["preCreateRegion", "canvasReady"]);
    expect(handlers.size).toBe(0);
  });

  it("skips a facility with Skip, and stops with Stop", () => {
    // Arrange
    const { env, notices, banner } = setup();
    createDrawMode(env).start([SMITHY, LIBRARY, BEDROOM]);

    // Act
    banner.press("skip");
    const shown = banner.status();
    banner.press("stop");

    // Assert
    expect(shown).toContain("Library");
    expect(notices.map((n) => n.message)).toEqual([
      `${D}.drawnNone{"scene":"Keep"} ${D}.skipped{"names":"Smithy"} ${D}.notDrawn{"names":"Library, Bedroom"}`,
    ]);
    expect(banner.el.removed).toBe(true);
  });

  it("calls back once the drawing ends, by Stop or after the last room", () => {
    // Arrange
    const stopped = setup();
    const finished = setup();
    const onStop = vi.fn();
    const onFinish = vi.fn();
    createDrawMode(stopped.env).start([SMITHY, LIBRARY], onStop);
    createDrawMode(finished.env).start([SMITHY], onFinish);
    const before = onStop.mock.calls.length + onFinish.mock.calls.length;

    // Act
    stopped.banner.press("stop");
    finished.banner.press("skip");

    // Assert
    expect(before).toBe(0);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("skips a facility deleted meanwhile", () => {
    // Arrange
    const { env, call, banner } = setup({ gone: [LIBRARY.uuid] });
    createDrawMode(env).start([SMITHY, LIBRARY, BEDROOM]);

    // Act
    call("preCreateRegion", newRegion().region, {}, drawn(), "gm1");

    // Assert
    expect(banner.status()).toContain("Bedroom");
  });

  it("stops on Esc, and keeps Esc that cancels a drawing, types or has a modifier", () => {
    // Arrange
    const { env, keys, canvas, notices } = setup();
    createDrawMode(env).start([SMITHY]);
    const ignored = [
      key("a"),
      key("Escape", { shiftKey: true }),
      key("Escape", { isComposing: true }),
      key("Escape", { target: { tagName: "INPUT" } }),
      key("Escape", { target: { isContentEditable: true } }),
    ];

    // Act
    for (const event of ignored) keys.fn?.(event);
    canvas.currentMouseManager = {};
    keys.fn?.(key("Escape"));
    canvas.currentMouseManager = null;
    const esc = key("Escape");
    keys.fn?.(esc);

    // Assert
    for (const event of ignored)
      expect(event.stopPropagation).not.toHaveBeenCalled();
    expect(esc.stopPropagation).toHaveBeenCalled();
    expect(esc.preventDefault).toHaveBeenCalled();
    expect(notices).toHaveLength(1);
  });

  it("stops when another scene is viewed, and follows a level change", () => {
    // Arrange
    const { env, call, canvas, banner, notices } = setup({ levels: 2 });
    createDrawMode(env).start([SMITHY]);

    // Act: another level of the same scene, then another scene
    canvas.level = { name: "Upstairs" };
    call("canvasReady", canvas);
    const shown = banner.status();
    canvas.scene = { id: "cellar", name: "Cellar" };
    call("canvasReady", canvas);

    // Assert
    expect(shown).toContain("Upstairs");
    expect(notices).toHaveLength(1);
    expect(banner.el.removed).toBe(true);
  });

  it("ends the drawing under way before starting another", () => {
    // Arrange
    const { env, notices } = setup();
    const mode = createDrawMode(env);
    mode.start([SMITHY]);

    // Act
    const again = mode.start([LIBRARY]);

    // Assert
    expect(again).toBe(true);
    expect(notices.map((n) => n.message)).toEqual([
      `${D}.drawnNone{"scene":"Keep"} ${D}.notDrawn{"names":"Smithy"}`,
    ]);
  });
});
