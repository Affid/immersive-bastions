import { afterEach, describe, expect, it, vi } from "vitest";
import { focusedKey, refocus } from "../../src/foundry/focus-keep.ts";

class FakeElement {
  readonly id: string;
  readonly attributes: { name: string; value: string }[];
  focus = vi.fn();
  constructor(id: string, attributes: Record<string, string> = {}) {
    this.id = id;
    this.attributes = Object.entries(attributes).map(([name, value]) => ({
      name,
      value,
    }));
  }
}

function root(inside: FakeElement | undefined, found?: FakeElement) {
  return {
    contains: (node: unknown) => node === inside,
    querySelector: vi.fn(() => found ?? null),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("focusedKey", () => {
  it("names the focused control by its id", () => {
    const tab = new FakeElement("ib-tab-rooms");
    vi.stubGlobal("document", { activeElement: tab });

    expect(focusedKey(root(tab))).toBe("#ib-tab-rooms");
  });

  it("names a control without an id by its data-ib attributes", () => {
    const button = new FakeElement("", {
      class: "x",
      "data-ib-preset": "capture",
      "data-ib-state": 'working:"craft"',
    });
    vi.stubGlobal("document", { activeElement: button });

    expect(focusedKey(root(button))).toBe(
      '[data-ib-preset="capture"][data-ib-state="working:\\"craft\\""]',
    );
  });

  it("names nothing when the focus is elsewhere, or can't be named", () => {
    const outside = new FakeElement("x");
    vi.stubGlobal("document", { activeElement: outside });
    expect(focusedKey(root(undefined))).toBeUndefined();

    const plain = new FakeElement("", { class: "x" });
    vi.stubGlobal("document", { activeElement: plain });
    expect(focusedKey(root(plain))).toBeUndefined();
  });

  it("names nothing without a document", () => {
    vi.stubGlobal("document", undefined);

    expect(focusedKey(root(undefined))).toBeUndefined();
  });
});

describe("refocus", () => {
  it("focuses the control that had the focus before the redraw", () => {
    const again = new FakeElement("ib-tab-rooms");
    const r = root(undefined, again);

    refocus(r, "#ib-tab-rooms");

    expect(r.querySelector).toHaveBeenCalledWith("#ib-tab-rooms");
    expect(again.focus).toHaveBeenCalled();
  });

  it("does nothing without a key or a match", () => {
    const r = root(undefined);

    refocus(r, undefined);
    refocus(r, "#gone");

    expect(r.querySelector).toHaveBeenCalledTimes(1);
  });
});
