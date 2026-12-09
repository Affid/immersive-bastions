import { afterEach, describe, expect, it, vi } from "vitest";
import {
  drawRoomsLoader,
  liveViewedScene,
  watchRooms,
} from "../../src/foundry/room-draw-live.ts";

const M = "immersive-bastions";
const SMITHY = { uuid: "Actor.a.Item.s", name: "Smithy" };

const region = (uuid?: unknown) => ({
  getFlag: (scope: string, key: string) =>
    scope === M && key === "facilityUuid" ? uuid : undefined,
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("liveViewedScene", () => {
  it("names the viewed scene and the facilities with a room on it", () => {
    // Arrange
    vi.stubGlobal("canvas", {
      ready: true,
      scene: {
        name: "Keep",
        regions: { contents: [region(SMITHY.uuid), region(), region(3)] },
      },
    });

    // Act
    const viewed = liveViewedScene();

    // Assert
    expect(viewed).toEqual({ name: "Keep", bound: new Set([SMITHY.uuid]) });
  });

  it("knows no scene while the canvas isn't ready", () => {
    vi.stubGlobal("canvas", { ready: false, scene: null });

    expect(liveViewedScene()).toBeUndefined();
  });
});

describe("drawRoomsLoader", () => {
  it("loads the mode once, on the first press, and starts each drawing", async () => {
    // Arrange
    const start = vi.fn(() => true);
    const make = vi.fn(() => ({ start }));
    const load = vi.fn(() => Promise.resolve(make));
    const deps = {
      port: {
        notify: vi.fn(),
        localize: (k: string) => k,
        fromUuidSync: (uuid: string) =>
          uuid === SMITHY.uuid ? { type: "facility" } : undefined,
      },
      isGM: () => true,
      onError: vi.fn(),
    };
    const draw = drawRoomsLoader(deps as never, load);

    // Act
    draw([SMITHY]);
    draw([SMITHY]);
    await flush();

    // Assert
    expect(load).toHaveBeenCalledTimes(1);
    expect(make).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenCalledWith([SMITHY]);
    const [given] = make.mock.calls[0] as unknown as [
      { roomFlag: string; exists: (uuid: string) => boolean },
    ];
    expect(given.roomFlag).toBe("facilityUuid");
    expect([given.exists(SMITHY.uuid), given.exists("Actor.x")]).toEqual([
      true,
      false,
    ]);
  });

  it("asks to reload when the chunk can't be loaded", async () => {
    // Arrange
    const deps = {
      port: { notify: vi.fn(), localize: (k: string) => k },
      isGM: () => true,
      onError: vi.fn(),
    };
    const draw = drawRoomsLoader(deps as never, () =>
      Promise.reject(new Error("offline")),
    );

    // Act
    draw([SMITHY]);
    await flush();

    // Assert
    expect(deps.onError).toHaveBeenCalled();
    expect(deps.port.notify).toHaveBeenCalledWith(
      "error",
      `${M}.windows.loadFailed`,
    );
  });
});

describe("watchRooms", () => {
  it("redraws when a room is drawn, changed or removed, or another scene shows", () => {
    // Arrange
    const on = vi.fn((_hook: string) => 1);
    const refresh = vi.fn();

    // Act
    watchRooms({ on }, refresh);
    watchRooms(undefined, refresh);

    // Assert
    expect(on.mock.calls.map(([hook]) => hook)).toEqual([
      "createRegion",
      "updateRegion",
      "deleteRegion",
      "canvasReady",
    ]);
  });
});
