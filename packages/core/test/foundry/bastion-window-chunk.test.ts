import { afterEach, describe, expect, it, vi } from "vitest";
import { bastionWindows } from "../../src/foundry/bastion-window-chunk.ts";
import type { ApplicationBase } from "../../src/foundry/console-window.ts";
import type { BastionDeps } from "../../src/foundry/start.ts";

class FakeApplication {
  static made = 0;
  element = null;
  constructor() {
    FakeApplication.made += 1;
  }
}

describe("bastionWindows", () => {
  it("makes the windows without opening one", () => {
    // Arrange
    const base = FakeApplication as unknown as ApplicationBase;

    // Act
    const windows = bastionWindows(base, {} as BastionDeps);
    windows.refresh();

    // Assert
    expect(typeof windows.open).toBe("function");
    expect(FakeApplication.made).toBe(0);
  });

  it("redraws the windows when rooms change on the map", () => {
    // Arrange
    const on = vi.fn(() => 1);
    vi.stubGlobal("Hooks", { on });
    const base = FakeApplication as unknown as ApplicationBase;

    // Act
    bastionWindows(base, {} as BastionDeps);

    // Assert
    expect(on).toHaveBeenCalledWith("createRegion", expect.any(Function));
    expect(on).toHaveBeenCalledWith("canvasReady", expect.any(Function));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
