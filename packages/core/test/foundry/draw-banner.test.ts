import { describe, expect, it, vi } from "vitest";
import {
  showBanner,
  statusHtml,
  type BannerElement,
  type BannerHost,
} from "../../src/foundry/draw-banner.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

const D = "immersive-bastions.draw";

/** An element that keeps its children by selector and its click handlers. */
function fakeElement(): BannerElement & {
  readonly attrs: Record<string, string>;
  readonly kids: Record<string, ReturnType<typeof fakeElement>>;
  removed: boolean;
  shown: boolean;
  click(target: unknown): void;
} {
  const clicks: ((event: { target: unknown }) => void)[] = [];
  const kids: Record<string, ReturnType<typeof fakeElement>> = {};
  const attrs: Record<string, string> = {};
  const el = {
    className: "",
    innerHTML: "",
    attrs,
    kids,
    removed: false,
    shown: false,
    setAttribute: (name: string, value: string) => {
      attrs[name] = value;
    },
    showPopover: () => {
      el.shown = true;
    },
    querySelector: (selector: string) => (kids[selector] ??= fakeElement()),
    addEventListener: (
      _type: "click",
      fn: (event: { target: unknown }) => void,
    ) => {
      clicks.push(fn);
    },
    remove: () => {
      el.removed = true;
    },
    click: (target: unknown) => {
      for (const fn of clicks) fn({ target });
    },
  };
  return el;
}

function host() {
  const made = fakeElement();
  const prepended: unknown[] = [];
  const page: BannerHost = {
    ownerDocument: { createElement: () => made },
    prepend: (el) => prepended.push(el),
  };
  return { page, made, prepended };
}

/** A click on the banner's button marked `attr`. */
const on = (action: string) => ({
  closest: (selector: string) =>
    selector === "[data-ib-draw]" ? { dataset: { ibDraw: action } } : null,
});

describe("statusHtml", () => {
  it("names the facility and where it is in the queue", () => {
    // Act
    const html = statusHtml({ name: "Smithy", at: "3", total: "4" }, "", l);

    // Assert
    expect(html).toBe(
      `<strong>${D}.banner{&quot;name&quot;:&quot;Smithy&quot;}</strong> <span class="ib-muted">${D}.count{&quot;at&quot;:&quot;3&quot;,&quot;total&quot;:&quot;4&quot;}</span>`,
    );
  });

  it("names the level drawn on, when there is one to name", () => {
    const html = statusHtml({ name: "Smithy", at: "1", total: "1" }, "Up", l);

    expect(html).toContain(
      `<span class="ib-muted">${D}.level{&quot;level&quot;:&quot;Up&quot;}</span>`,
    );
  });

  it("escapes a facility's name", () => {
    const html = statusHtml({ name: "<b>", at: "1", total: "1" }, "", l);

    expect(html).not.toContain("<b>");
  });
});

describe("showBanner", () => {
  it("puts a labelled banner with Skip and Stop on top of the page", () => {
    // Arrange
    const { page, made, prepended } = host();

    // Act
    showBanner(page, l, { skip: vi.fn(), stop: vi.fn() });

    // Assert
    expect(prepended).toEqual([made]);
    expect(made.className).toBe(
      "dnd5e2 immersive-bastions-sheet ib-draw-banner",
    );
    expect(made.attrs).toEqual({
      role: "group",
      "aria-label": `${D}.label`,
      popover: "manual",
    });
    expect(made.shown).toBe(true);
    expect(made.innerHTML).toContain('role="status"');
    expect(made.innerHTML).toMatch(
      /<button type="button" class="ib-btn" data-ib-draw="skip"[^>]*>immersive-bastions.draw.skip<\/button>/,
    );
    expect(made.innerHTML).toContain(
      `aria-label="${D}.stopAll">${D}.stop</button>`,
    );
  });

  it("shows the status and names the facility Skip leaves out", () => {
    // Arrange
    const { page, made } = host();
    const banner = showBanner(page, l, { skip: vi.fn(), stop: vi.fn() });

    // Act
    banner.update("<strong>Smithy</strong>", "Skip Smithy");

    // Assert
    expect(made.kids["[data-ib-draw-status]"]?.innerHTML).toBe(
      "<strong>Smithy</strong>",
    );
    expect(made.kids['[data-ib-draw="skip"]']?.attrs["aria-label"]).toBe(
      "Skip Smithy",
    );
  });

  it("runs Skip and Stop from their buttons, and nothing from elsewhere", () => {
    // Arrange
    const { page, made } = host();
    const actions = { skip: vi.fn(), stop: vi.fn() };
    showBanner(page, l, actions);

    // Act
    made.click(on("skip"));
    made.click(on("stop"));
    made.click({ closest: () => null });
    made.click(null);

    // Assert
    expect(actions.skip).toHaveBeenCalledTimes(1);
    expect(actions.stop).toHaveBeenCalledTimes(1);
  });

  it("takes itself off the page", () => {
    // Arrange
    const { page, made } = host();
    const banner = showBanner(page, l, { skip: vi.fn(), stop: vi.fn() });

    // Act
    banner.remove();

    // Assert
    expect(made.removed).toBe(true);
  });
});
