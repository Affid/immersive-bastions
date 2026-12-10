import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createFiller,
  createPressKeeper,
  fill,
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

/** A drawn control: named by its id or its data-ib attributes. */
class Drawn extends FakeElement {
  value: string;
  readonly isField: boolean;
  constructor(
    id: string,
    attributes: Record<string, string>,
    value = "",
    isField = false,
  ) {
    super(id, attributes);
    this.value = value;
    this.isField = isField;
  }
  get selector(): string {
    if (this.id) return `#${this.id}`;
    return this.attributes
      .filter((a) => a.name.startsWith("data-ib-"))
      .map((a) => `[${a.name}="${a.value}"]`)
      .join("");
  }
}

/** A window's content: setting its HTML draws fresh controls. */
class FakeContent {
  scrollTop = 0;
  controls: Drawn[] = [];
  private html = "";
  readonly draws: string[] = [];
  private readonly draw: (html: string) => Drawn[];
  constructor(draw: (html: string) => Drawn[]) {
    this.draw = draw;
  }
  get innerHTML(): string {
    return this.html;
  }
  set innerHTML(html: string) {
    this.html = html;
    this.draws.push(html);
    this.controls = this.draw(html);
    this.scrollTop = 0;
  }
  contains(node: unknown): boolean {
    return this.controls.includes(node as Drawn);
  }
  querySelector(selector: string): Drawn | null {
    return this.controls.find((c) => c.selector === selector) ?? null;
  }
  querySelectorAll(): Drawn[] {
    return this.controls.filter((c) => c.isField);
  }
}

/** Draws a button and a weeks field; "bare" draws neither. */
const runContent = () =>
  new FakeContent((html) =>
    html === "bare"
      ? []
      : [
          new Drawn("", { "data-ib-run": "play" }),
          new Drawn("", { "data-ib-run": "weeks" }, "4", true),
          new Drawn("open-tab", {}),
        ],
  );

describe("fill", () => {
  it("keeps the scroll, what was typed and the focus across a redraw", () => {
    // Arrange: scrolled, "12" typed, the focus on Play
    const content = runContent();
    content.innerHTML = "first";
    content.scrollTop = 120;
    const [play, weeks] = content.controls;
    if (weeks) weeks.value = "12";
    vi.stubGlobal("document", { activeElement: play });
    let seen: string | undefined;

    // Act
    fill(content, "second", () => {
      seen = content.controls[1]?.value;
    });

    // Assert: the values back before the wiring, the focus on the new Play
    expect(content.innerHTML).toBe("second");
    expect(seen).toBe("12");
    expect(content.scrollTop).toBe(120);
    expect(content.controls[0]?.focus).toHaveBeenCalled();
  });

  it("puts the focus where the window says instead, or where it falls back", () => {
    // Arrange
    const content = runContent();
    content.innerHTML = "first";
    vi.stubGlobal("document", { activeElement: content.controls[0] });

    // Act: moved on purpose, then a control that is gone
    fill(content, "second", () => undefined, {
      instead: () => "#open-tab",
    });
    const moved = content.controls[2]?.focus;
    vi.stubGlobal("document", { activeElement: content.controls[0] });
    fill(content, "bare", () => undefined, { fallback: "#open-tab" });

    // Assert
    expect(moved).toHaveBeenCalled();
    expect(content.controls).toEqual([]);
  });

  it("falls back when the control with the focus is gone", () => {
    // Arrange
    const content = new FakeContent((html) =>
      html === "first"
        ? [new Drawn("", { "data-ib-x": "1" })]
        : [new Drawn("open-tab", {})],
    );
    content.innerHTML = "first";
    vi.stubGlobal("document", { activeElement: content.controls[0] });

    // Act
    fill(content, "second", () => undefined, { fallback: "#open-tab" });

    // Assert
    expect(content.controls[0]?.focus).toHaveBeenCalled();
  });

  it("moves no focus when none was in the window", () => {
    const content = runContent();
    content.innerHTML = "first";
    vi.stubGlobal("document", { activeElement: null });

    fill(content, "second", () => undefined, { fallback: "#open-tab" });

    expect(content.controls[2]?.focus).not.toHaveBeenCalled();
  });
});

describe("createFiller", () => {
  it("leaves the content alone when it would draw the same again", () => {
    // Arrange
    const filler = createFiller();
    const content = runContent();
    const wire = vi.fn();

    // Act
    const first = filler.fill(content, "a", wire);
    const same = filler.fill(content, "a", wire);
    const changed = filler.fill(content, "b", wire);

    // Assert
    expect([first, same, changed]).toEqual([true, false, true]);
    expect(content.draws).toEqual(["a", "b"]);
    expect(wire).toHaveBeenCalledTimes(2);
  });

  it("fills again after forget, and into new content, as after a close", () => {
    // Arrange
    const filler = createFiller();
    const content = runContent();
    filler.fill(content, "a", () => undefined);

    // Act
    filler.forget();
    const forgotten = filler.fill(content, "a", () => undefined);
    const reopened = runContent();
    const fresh = filler.fill(reopened, "a", () => undefined);

    // Assert
    expect(forgotten).toBe(true);
    expect(fresh).toBe(true);
    expect(reopened.draws).toEqual(["a"]);
  });
});

describe("createPressKeeper", () => {
  const button = (dataset: Record<string, string> = {}) => ({
    dataset,
    disabled: false,
  });

  /** Work that runs until the test ends it. */
  function pending() {
    let end = (): void => undefined;
    let fail = (_error: Error): void => undefined;
    const work = vi.fn(
      () =>
        new Promise<void>((resolve, reject) => {
          end = resolve;
          fail = reject;
        }),
    );
    return {
      work,
      end: () => {
        end();
      },
      fail: (error: Error) => {
        fail(error);
      },
    };
  }

  it("keeps a redrawn button off while its work runs, by its data-ib values only", async () => {
    // Arrange
    const keeper = createPressKeeper();
    const job = pending();
    const pressed = keeper.press(
      button({ ibRoomStudy: "m1", ibOrigin: "khyber" }),
      job.work,
    );
    const same = button({ ibRoomStudy: "m1", ibOrigin: "khyber", tip: "x" });
    const other = button({ ibRoomStudy: "m1", ibOrigin: "dhakaan" });

    // Act
    keeper.keep([same, other]);
    await keeper.press(same, job.work);
    const whileRunning = [same.disabled, other.disabled];
    job.end();
    await pressed;

    // Assert
    expect(job.work).toHaveBeenCalledTimes(1);
    expect(whileRunning).toEqual([true, false]);
    expect(same.disabled).toBe(false);
  });

  it("keeps a button without data-ib values on its own, and passes a failure on", async () => {
    // Arrange
    const keeper = createPressKeeper();
    const job = pending();
    const first = button();
    const second = button();
    const failure = new Error("refused");
    const quick = vi.fn(() => Promise.resolve());

    // Act
    const pressed = keeper.press(first, job.work);
    keeper.keep([second]);
    await keeper.press(second, quick);
    job.fail(failure);

    // Assert
    await expect(pressed).rejects.toBe(failure);
    expect(quick).toHaveBeenCalledTimes(1);
    expect([first.disabled, second.disabled]).toEqual([false, false]);
  });
});
