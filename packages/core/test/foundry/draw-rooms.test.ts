import { afterEach, describe, expect, it, vi } from "vitest";
import { makeDrawMode } from "../../src/foundry/draw-rooms.ts";

const SMITHY = { uuid: "Actor.a.Item.s", name: "Smithy" };

/** A page element that takes the banner and finds its parts. */
function element() {
  const el = {
    className: "",
    innerHTML: "",
    setAttribute: vi.fn(),
    querySelector: () => null,
    addEventListener: vi.fn(),
    remove: vi.fn(),
    ownerDocument: { createElement: () => element() },
    prepend: vi.fn(),
  };
  return el;
}

function stubFoundry(top: ReturnType<typeof element> | null) {
  const hooks = { on: vi.fn(() => 1), off: vi.fn() };
  const body = element();
  const keys = { add: vi.fn(), remove: vi.fn() };
  vi.stubGlobal("Hooks", hooks);
  vi.stubGlobal("canvas", {
    ready: true,
    scene: { id: "keep", name: "Keep" },
    regions: { activate: vi.fn(), releaseAll: vi.fn() },
  });
  vi.stubGlobal("ui", { controls: { control: { name: "tokens" } } });
  vi.stubGlobal("document", {
    getElementById: (id: string) => (id === "ui-top" ? top : null),
    body,
  });
  vi.stubGlobal("addEventListener", keys.add);
  vi.stubGlobal("removeEventListener", keys.remove);
  return { hooks, body, keys };
}

const port = {
  localize: (key: string) => key,
  notify: vi.fn(),
  userId: () => "gm1",
};

const rules = { roomFlag: "facilityUuid", exists: () => true };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("makeDrawMode", () => {
  it("puts the banner on top of the canvas and listens to keys before Foundry", () => {
    // Arrange
    const top = element();
    const { hooks, keys } = stubFoundry(top);
    const mode = makeDrawMode({ port, isGM: () => true, ...rules });

    // Act
    const started = mode.start([SMITHY]);

    // Assert
    expect(started).toBe(true);
    expect(top.prepend).toHaveBeenCalledTimes(1);
    expect(hooks.on).toHaveBeenCalledWith(
      "preCreateRegion",
      expect.any(Function),
    );
    expect(keys.add).toHaveBeenCalledWith(
      "keydown",
      expect.any(Function),
      true,
    );
  });

  it("falls back to the page's body, and stops listening when it ends", () => {
    // Arrange
    const { body, keys, hooks } = stubFoundry(null);
    const mode = makeDrawMode({ port, isGM: () => true, ...rules });
    mode.start([SMITHY]);
    const [, listener] = keys.add.mock.calls[0] as unknown as [string, object];

    // Act: starting again ends the first drawing
    mode.start([SMITHY]);

    // Assert
    expect(body.prepend).toHaveBeenCalledTimes(2);
    expect(keys.remove).toHaveBeenCalledWith("keydown", listener, true);
    expect(hooks.off).toHaveBeenCalledWith("canvasReady", 1);
  });
});
