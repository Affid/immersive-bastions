import { describe, expect, it } from "vitest";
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
});
