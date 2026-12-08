import { describe, expect, it, vi } from "vitest";
import type { ApplicationBase } from "../../src/foundry/console-window.ts";
import {
  createBastionWindows,
  type TabPart,
} from "../../src/foundry/bastion-window.ts";
import type { ActorDocument } from "../../src/foundry/types.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

const T = "immersive-bastions.bastion";

class FakeElement {
  focused = 0;
  readonly attributes = new Map<string, string>();
  focus(): void {
    this.focused += 1;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
}

class FakeContent {
  innerHTML = "";
  scrollTop = 0;
  readonly style: Record<string, string> = {};
  readonly panels = new Map<string, FakeElement>();
  readonly activeTab = new FakeElement();
  querySelector(selector: string): FakeElement | null {
    if (selector.includes("aria-selected")) return this.activeTab;
    const tab = /data-ib-panel="([a-z]+)"/.exec(selector)?.[1];
    if (!tab || !this.innerHTML.includes(`data-ib-panel="${tab}"`)) return null;
    const panel = this.panels.get(tab) ?? new FakeElement();
    this.panels.set(tab, panel);
    return panel;
  }
  querySelectorAll(): FakeElement[] {
    return [];
  }
}

class FakeApplication {
  static instances: FakeApplication[] = [];
  content = new FakeContent();
  element: FakeElement & { style: Record<string, string> } = Object.assign(
    new FakeElement(),
    { style: {} },
  );
  renders = 0;
  fronted = 0;
  readonly options: { id?: string };
  constructor(options: { id?: string } = {}) {
    this.options = options;
    FakeApplication.instances.push(this);
  }
  async render(): Promise<this> {
    this.renders += 1;
    const html = await this._renderHTML();
    this._replaceHTML(html, this.content);
    return this;
  }
  bringToFront(): void {
    this.fronted += 1;
  }
  _renderHTML(): Promise<unknown> {
    return Promise.resolve("");
  }
  _replaceHTML(_result: unknown, _content: FakeContent): void {
    // Replaced by the window.
  }
  _onClose(): void {
    // Replaced by the window.
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  FakeApplication.instances = [];
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  const wired: { tab: string; character: ActorDocument }[] = [];
  const part = (tab: "overview" | "facilities"): TabPart<object> => ({
    tab,
    html: (c) => `<p>${tab} of ${c.name}</p>`,
    wire: (_panel, _app, c) => {
      wired.push({ tab, character: c });
    },
  });
  const deps = { port: world.port, onError: vi.fn() };
  const windows = createBastionWindows(
    FakeApplication as unknown as ApplicationBase,
    deps,
    [part("overview"), part("facilities")],
  );
  return { world, character, windows, wired, deps };
}

const app = (): FakeApplication => {
  const found = FakeApplication.instances[0];
  if (!found) throw new Error("No window");
  return found;
};

describe("createBastionWindows", () => {
  it("opens one window per character, in front, on the Overview tab", async () => {
    const { character, windows } = setup();

    windows.open(character);
    windows.open(character);
    await flush();

    expect(FakeApplication.instances).toHaveLength(1);
    expect(app().fronted).toBe(2);
    expect(app().content.innerHTML).toContain('role="tablist"');
    expect(app().content.innerHTML).toMatch(
      /data-ib-tab="overview" aria-selected="true"|aria-selected="true" tabindex="0" data-ib-tab="overview"/,
    );
    expect(app().content.innerHTML).toContain("<p>facilities of Hero</p>");
  });

  it("wires every tab's panel with the window and the character", async () => {
    const { character, windows, wired } = setup();

    windows.open(character);
    await flush();

    expect(wired.map((w) => w.tab)).toEqual(["overview", "facilities"]);
    expect(wired[0]?.character).toBe(character);
  });

  it("opens on the asked tab, and moves an open window to it", async () => {
    const { character, windows } = setup();

    windows.open(character, "facilities");
    await flush();
    expect(app().content.innerHTML).toContain(
      'aria-selected="true" tabindex="0" data-ib-tab="facilities"',
    );

    windows.open(character, "overview");
    await flush();
    expect(app().content.innerHTML).toContain(
      'aria-selected="true" tabindex="0" data-ib-tab="overview"',
    );
  });

  it("opens at a facility: its card's name is scrolled to and takes the focus", async () => {
    // Arrange
    const { character, windows } = setup();
    const name = Object.assign(new FakeElement(), {
      scrollIntoView: vi.fn(),
    });
    const asked: string[] = [];
    windows.open(character);
    await flush();
    Object.assign(app().element, {
      querySelector: (selector: string) => {
        asked.push(selector);
        return name;
      },
    });

    // Act
    windows.open(character, "facilities", null, "f1");
    windows.open(character, "facilities", null, '"] *, [x="');
    await flush();

    // Assert
    expect(asked).toEqual(['[data-ib-room-card="f1"] [data-ib-room-sheet]']);
    expect(name.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(name.focused).toBe(1);
  });

  it("asks for the focus on the open tab when first drawn, names itself, and keeps its scroll", async () => {
    // Arrange
    const { character, windows } = setup();
    windows.open(character);
    await flush();
    const first = app().content.innerHTML;
    app().content.scrollTop = 120;

    // Act
    windows.refresh();
    await flush();

    // Assert: Foundry focuses `[autofocus]` when it first shows a window
    expect(first).toContain('data-ib-tab="overview" autofocus');
    expect(app().content.innerHTML).not.toContain("autofocus");
    expect(app().element.attributes.get("aria-label")).toBe(
      `${T}.title {"name":"Hero"}`,
    );
    expect(app().content.scrollTop).toBe(120);
    expect(app().renders).toBe(2);
  });

  it("puts back what was picked before the panels are wired, so they see it", async () => {
    // Arrange: a kept list, which a new draw would reset
    FakeApplication.instances = [];
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const kept = {
      attributes: [{ name: "data-ib-pick", value: "1" }],
      value: "picked",
    };
    const seen: string[] = [];
    const windows = createBastionWindows(
      FakeApplication as unknown as ApplicationBase,
      { port: world.port, onError: vi.fn() },
      [
        {
          tab: "overview",
          html: () => `<p>${String(seen.length)}</p>`,
          wire: () => {
            seen.push(kept.value);
          },
        },
      ],
    );
    windows.open(character);
    await flush();
    const content = app().content;
    let html = content.innerHTML;
    Object.defineProperty(content, "innerHTML", {
      get: () => html,
      set: (value: string) => {
        html = value;
        kept.value = "";
      },
    });
    Object.assign(content, {
      querySelectorAll: (selector: string) =>
        selector.includes("data-ib-keep") ? [kept] : [],
      querySelector: (selector: string) =>
        selector === '[data-ib-pick="1"]'
          ? kept
          : FakeContent.prototype.querySelector.call(content, selector),
    });
    kept.value = "picked";

    // Act
    windows.refresh();
    await flush();

    // Assert
    expect(seen.at(-1)).toBe("picked");
  });

  it("gives the focus back to what opened it, each time it opens", async () => {
    // Arrange: opened from one button, closed, opened again from another
    const first = new FakeElement();
    const second = new FakeElement();
    vi.stubGlobal("document", { activeElement: first });
    const { character, windows } = setup();
    windows.open(character);
    await flush();
    app()._onClose();
    vi.stubGlobal("document", { activeElement: second });
    windows.open(character);
    await flush();

    // Act
    app()._onClose();

    // Assert
    expect(first.focused).toBe(1);
    expect(second.focused).toBe(1);
    vi.unstubAllGlobals();
  });

  it("asks for the focus on the open tab again when reopened", async () => {
    const { character, windows } = setup();
    windows.open(character);
    await flush();
    app()._onClose();

    windows.open(character);
    await flush();

    expect(app().content.innerHTML).toContain(
      'data-ib-tab="overview" autofocus',
    );
  });

  it("hands the focus to the open tab when it opens on another one", async () => {
    // Arrange: the Overview tab has the focus, as after the first open
    const { character, windows } = setup();
    windows.open(character);
    await flush();
    const content = app().content;
    const overview = new FakeElement();
    const id = `immersive-bastions-bastion-${character.id}-tab-overview`;
    Object.assign(content, {
      contains: () => true,
      querySelector: (selector: string) =>
        selector === `#${id}`
          ? overview
          : FakeContent.prototype.querySelector.call(content, selector),
    });
    vi.stubGlobal("document", { activeElement: { id } });

    // Act
    windows.open(character, "facilities");
    await flush();
    vi.unstubAllGlobals();

    // Assert
    expect(overview.focused).toBe(0);
    expect(content.activeTab.focused).toBeGreaterThan(0);
  });

  it("changes nothing when a redraw would draw the same, and stays within the screen", async () => {
    // Arrange: drawn twice, so the first draw's autofocus is gone
    const { character, windows, wired } = setup();
    windows.open(character);
    await flush();
    windows.refresh();
    await flush();
    const before = wired.length;

    // Act
    windows.open(character);
    await flush();

    // Assert
    expect(wired.length).toBe(before);
    expect(app().element.style.maxHeight).toBe("calc(100vh - 32px)");
  });

  it("draws again when asked for the tab it last drew, after another was picked inside", async () => {
    // Arrange: drawn twice, so the first draw's autofocus is gone
    const { character, windows, wired } = setup();
    windows.open(character, "overview");
    await flush();
    windows.refresh();
    await flush();
    const before = wired.length;
    // A tab picked inside the window shows its panel without a redraw.
    (app() as unknown as { tab: string }).tab = "facilities";

    // Act
    windows.open(character, "overview");
    await flush();

    // Assert
    expect(wired.length).toBeGreaterThan(before);
  });
});
