import { afterEach, describe, expect, it, vi } from "vitest";
import {
  focusedKey,
  refocus,
  restoreValues,
  typedValues,
} from "../../src/foundry/focus-keep.ts";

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

  it("says whether it found the control, and ignores a selector that fails", () => {
    const r = root(undefined);
    const broken = {
      querySelector: vi.fn(() => {
        throw new Error("bad selector");
      }),
    };

    expect(refocus(r, undefined)).toBe(false);
    expect(refocus(r, "#gone")).toBe(false);
    expect(refocus(broken, "#x")).toBe(false);
    expect(refocus(root(undefined, new FakeElement("x")), "#x")).toBe(true);
    expect(r.querySelector).toHaveBeenCalledTimes(1);
  });
});

describe("focusedKey's escaping", () => {
  it("escapes an id with CSS's own escape when there is one", () => {
    const odd = new FakeElement("a b");
    vi.stubGlobal("document", { activeElement: odd });
    vi.stubGlobal("CSS", { escape: (v: string) => v.replace(" ", "\\ ") });

    expect(focusedKey(root(odd))).toBe("#a\\ b");
  });
});

class FakeField extends FakeElement {
  value: string;
  constructor(attributes: Record<string, string>, value: string) {
    super("", attributes);
    this.value = value;
  }
}

describe("typedValues and restoreValues", () => {
  it("keeps what was typed into the window's fields across a redraw", () => {
    // Arrange
    const before = new FakeField({ "data-ib-deposit": "gp" }, "40");
    const unnamed = new FakeField({ class: "x" }, "9");
    const values = typedValues({
      querySelectorAll: () => [before, unnamed],
    });
    const after = new FakeField({ "data-ib-deposit": "gp" }, "");

    // Act
    restoreValues({ querySelector: () => after }, values);

    // Assert
    expect([...values.keys()]).toEqual(['[data-ib-deposit="gp"]']);
    expect(after.value).toBe("40");
  });

  it("keeps the choice in a list marked to keep, but not in other lists", () => {
    // Arrange: the guild's list is a choice made before a button; the
    // roster's "Move to" list acts at once and must start empty again
    const pick = new FakeField(
      { "data-ib-guild-of": "f1", "data-ib-keep": "" },
      "bakers",
    );
    const querySelectorAll = vi.fn(() => [pick]);

    // Act
    const values = typedValues({ querySelectorAll });

    // Assert
    expect(querySelectorAll).toHaveBeenCalledWith(
      "input, select[data-ib-keep]",
    );
    expect([...values]).toEqual([
      ['[data-ib-guild-of="f1"][data-ib-keep=""]', "bakers"],
    ]);
  });

  it("leaves fields that are gone or unchanged alone", () => {
    const values = new Map([['[data-ib-deposit="gp"]', "5"]]);
    const same = new FakeField({}, "5");

    expect(() => {
      restoreValues({ querySelector: () => null }, values);
    }).not.toThrow();
    restoreValues({ querySelector: () => same }, values);
    expect(same.value).toBe("5");
  });
});
