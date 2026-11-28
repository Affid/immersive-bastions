import { describe, expect, it, vi } from "vitest";
import {
  isBastionTab,
  nextTab,
  panelHtml,
  tabsHtml,
  wireTabs,
  type BastionTab,
} from "../../src/foundry/bastion-tabs.ts";

const T = "immersive-bastions.bastion";
const l = (key: string): string => key;
const TABS: readonly BastionTab[] = ["overview", "rooms", "staff", "ledger"];

describe("nextTab", () => {
  it("moves with the arrow keys, wrapping round", () => {
    expect(nextTab(TABS, "overview", "ArrowRight")).toBe("rooms");
    expect(nextTab(TABS, "ledger", "ArrowRight")).toBe("overview");
    expect(nextTab(TABS, "overview", "ArrowLeft")).toBe("ledger");
    expect(nextTab(TABS, "rooms", "ArrowDown")).toBe("staff");
    expect(nextTab(TABS, "rooms", "ArrowUp")).toBe("overview");
  });

  it("goes to the first and last tab with Home and End", () => {
    expect(nextTab(TABS, "staff", "Home")).toBe("overview");
    expect(nextTab(TABS, "rooms", "End")).toBe("ledger");
  });

  it("ignores other keys", () => {
    expect(nextTab(TABS, "rooms", "Enter")).toBeUndefined();
  });
});

describe("isBastionTab", () => {
  it("knows the four tabs and nothing else", () => {
    for (const tab of TABS) expect(isBastionTab(tab)).toBe(true);
    expect(isBastionTab("history")).toBe(false);
  });
});

describe("tabsHtml and panelHtml", () => {
  it("marks the tabs up for screen readers, the active one selected and reachable", () => {
    const html = tabsHtml(TABS, "rooms", "ib-x", l);

    expect(html).toContain('role="tablist"');
    expect(html).toContain(`aria-label="${T}.tabs.label"`);
    expect(html).toContain(
      'role="tab" id="ib-x-tab-rooms" aria-controls="ib-x-panel-rooms" aria-selected="true" tabindex="0"',
    );
    expect(html).toContain(
      'role="tab" id="ib-x-tab-staff" aria-controls="ib-x-panel-staff" aria-selected="false" tabindex="-1"',
    );
    expect(html).toContain(`${T}.tabs.ledger`);
    expect(html).not.toContain("autofocus");
    expect(tabsHtml(TABS, "rooms", "ib-x", l, true)).toContain(
      'data-ib-tab="rooms" autofocus',
    );
  });

  it("hides the panels of the other tabs", () => {
    expect(panelHtml("rooms", "rooms", "ib-x", "<p>in</p>")).toBe(
      '<section role="tabpanel" id="ib-x-panel-rooms" aria-labelledby="ib-x-tab-rooms" data-ib-panel="rooms" class="ib-panel"><p>in</p></section>',
    );
    expect(panelHtml("staff", "rooms", "ib-x", "")).toContain(" hidden>");
  });
});

class FakeTab {
  readonly dataset: Record<string, string>;
  readonly attributes = new Map<string, string>();
  tabIndex = -1;
  focus = vi.fn();
  private readonly listeners = new Map<string, (event: object) => void>();
  constructor(tab: string) {
    this.dataset = { ibTab: tab };
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  addEventListener(event: string, fn: (event: object) => void): void {
    this.listeners.set(event, fn);
  }
  fire(event: string, data: object = {}): object {
    const e = { preventDefault: vi.fn(), ...data };
    this.listeners.get(event)?.(e);
    return e;
  }
}

class FakePanel {
  readonly dataset: Record<string, string>;
  hidden = false;
  constructor(tab: string) {
    this.dataset = { ibPanel: tab };
  }
}

function root() {
  const tabs = TABS.map((t) => new FakeTab(t));
  const panels = TABS.map((t) => new FakePanel(t));
  return {
    tabs,
    panels,
    querySelectorAll: (selector: string) =>
      selector === "[data-ib-tab]" ? tabs : panels,
  };
}

describe("wireTabs", () => {
  it("shows the clicked tab's panel and marks it selected", () => {
    // Arrange
    const r = root();
    const selected = vi.fn();
    wireTabs(r, TABS, selected);

    // Act
    r.tabs[2]?.fire("click");

    // Assert
    expect(selected).toHaveBeenCalledWith("staff");
    expect(r.tabs[2]?.attributes.get("aria-selected")).toBe("true");
    expect(r.tabs[2]?.tabIndex).toBe(0);
    expect(r.tabs[0]?.attributes.get("aria-selected")).toBe("false");
    expect(r.panels.map((p) => p.hidden)).toEqual([true, true, false, true]);
  });

  it("moves to the next tab and its focus with the arrow keys", () => {
    const r = root();
    const selected = vi.fn();
    wireTabs(r, TABS, selected);

    const event = r.tabs[0]?.fire("keydown", { key: "ArrowRight" });

    expect(selected).toHaveBeenCalledWith("rooms");
    expect(r.tabs[1]?.focus).toHaveBeenCalled();
    expect(
      (event as { preventDefault: () => void } | undefined)?.preventDefault,
    ).toHaveBeenCalled();
  });

  it("leaves other keys alone", () => {
    const r = root();
    const selected = vi.fn();
    wireTabs(r, TABS, selected);

    r.tabs[0]?.fire("keydown", { key: "a" });

    expect(selected).not.toHaveBeenCalled();
  });
});
