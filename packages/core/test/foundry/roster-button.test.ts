import { describe, expect, it, vi } from "vitest";
import { placeRosterButton } from "../../src/foundry/roster-button.ts";

class FakeElement {
  hidden = false;
  removed = false;
  readonly inserted: string[] = [];
  readonly listeners = new Map<string, () => void>();
  insertAdjacentHTML(_where: string, html: string): void {
    this.inserted.push(html);
  }
  remove(): void {
    this.removed = true;
  }
  addEventListener(event: string, fn: () => void): void {
    this.listeners.set(event, fn);
  }
}

class FakeTab {
  readonly native = new FakeElement();
  readonly contents = new FakeElement();
  readonly button = new FakeElement();
  readonly old = new FakeElement();
  private readonly hasNative: boolean;
  constructor(hasNative = true) {
    this.hasNative = hasNative;
  }
  querySelector(selector: string): FakeElement | null {
    if (selector === "section.roster")
      return this.hasNative ? this.native : null;
    if (selector === "section.contents") return this.contents;
    if (selector === "[data-ib-roster]") return this.button;
    if (selector === ".immersive-bastions-staff") return this.old;
    return null;
  }
}

describe("placeRosterButton", () => {
  it("hides dnd5e's defender list and puts the Staff button in its place", () => {
    // Arrange
    const tab = new FakeTab();
    const open = vi.fn();

    // Act
    placeRosterButton(tab, "Staff <roster>", open);
    tab.button.listeners.get("click")?.();

    // Assert
    expect(tab.old.removed).toBe(true);
    expect(tab.native.hidden).toBe(true);
    expect(tab.native.inserted[0]).toContain("data-ib-roster");
    expect(tab.native.inserted[0]).toContain("Staff &lt;roster&gt;");
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("goes after the facilities when dnd5e shows no defender list", () => {
    const tab = new FakeTab(false);

    placeRosterButton(tab, "Staff", vi.fn());

    expect(tab.contents.inserted[0]).toContain("data-ib-roster");
  });
});
