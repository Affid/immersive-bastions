import { describe, expect, it, vi } from "vitest";
import {
  createCharmItemsWindow,
  type CharmItemsWindowDeps,
} from "../../src/foundry/charm-items-window.ts";
import type { WritableSettings } from "../../src/foundry/gm-state.ts";
import { FakeItem, fakeWorld } from "../fakes.ts";

const T = "immersive-bastions.charmItems";

interface FakeEvent {
  preventDefault(): void;
  readonly dataTransfer?: { getData(type: string): string };
}
type Listener = (event: FakeEvent) => void;

class FakeElement {
  readonly listeners = new Map<string, Listener>();
  readonly dataset: Record<string, string>;
  readonly name: string;
  value: string;
  readonly invalid: boolean;
  input: FakeElement | null = null;
  focused = 0;
  constructor(
    options: {
      dataset?: Record<string, string>;
      name?: string;
      value?: string;
      invalid?: boolean;
    } = {},
  ) {
    this.dataset = options.dataset ?? {};
    this.name = options.name ?? "";
    this.value = options.value ?? "";
    this.invalid = options.invalid ?? false;
  }
  addEventListener(event: string, fn: Listener): void {
    this.listeners.set(event, fn);
  }
  querySelector(): FakeElement | null {
    return this.input;
  }
  focus(): void {
    this.focused += 1;
  }
  fire(event: string, text?: string): boolean {
    let prevented = false;
    this.listeners.get(event)?.({
      preventDefault: () => {
        prevented = true;
      },
      ...(text === undefined ? {} : { dataTransfer: { getData: () => text } }),
    });
    return prevented;
  }
}

class FakeContent {
  innerHTML = "";
  readonly form = new FakeElement();
  private made:
    | { fields: FakeElement[]; buttons: FakeElement[]; rows: FakeElement[] }
    | undefined;
  private parsedHtml: string | undefined;
  /** The same controls until the HTML changes, as in a page. */
  private parsed() {
    if (this.made && this.parsedHtml === this.innerHTML) return this.made;
    this.parsedHtml = this.innerHTML;
    const fields = [...this.innerHTML.matchAll(/<input[^>]*>/g)].map(
      ([tag]) =>
        new FakeElement({
          name: /name="([^"]*)"/.exec(tag)?.[1] ?? "",
          value: (/value="([^"]*)"/.exec(tag)?.[1] ?? "").replace(
            /&quot;/g,
            '"',
          ),
          invalid: tag.includes(`aria-invalid="true"`),
        }),
    );
    const buttons = [
      ...this.innerHTML.matchAll(
        /data-ib-charm="([^"]*)"(?: data-key="([^"]*)")?/g,
      ),
    ].map(
      (m) =>
        new FakeElement({
          dataset: { ibCharm: m[1] ?? "", key: m[2] ?? "" },
        }),
    );
    const rows = [
      ...this.innerHTML.matchAll(/data-ib-charm-row="([^"]*)"/g),
    ].map((m) => {
      const row = new FakeElement({ dataset: { ibCharmRow: m[1] ?? "" } });
      row.input = fields.find((f) => f.name === m[1]) ?? null;
      return row;
    });
    this.made = { fields, buttons, rows };
    return this.made;
  }
  querySelector(selector: string): FakeElement | null {
    if (selector === "form") return this.innerHTML ? this.form : null;
    const { fields } = this.parsed();
    if (selector === `[aria-invalid="true"]`)
      return fields.find((f) => f.invalid) ?? null;
    const named = /^input\[name="([^"]*)"\]$/.exec(selector);
    if (named) return fields.find((f) => f.name === named[1]) ?? null;
    return selector === "input" ? (fields[0] ?? null) : null;
  }
  querySelectorAll(selector: string): FakeElement[] {
    const { fields, buttons, rows } = this.parsed();
    if (selector === "input[name]") return fields;
    if (selector === "[data-ib-charm-row]") return rows;
    return selector === "[data-ib-charm]" ? buttons : [];
  }
  field(name: string): FakeElement {
    const found = this.parsed().fields.find((f) => f.name === name);
    if (!found) throw new Error(`No field ${name}`);
    return found;
  }
  button(action: string, key = ""): FakeElement {
    const found = this.parsed().buttons.find(
      (b) =>
        b.dataset.ibCharm === action && (key === "" || b.dataset.key === key),
    );
    if (!found) throw new Error(`No button ${action}`);
    return found;
  }
  row(key: string): FakeElement {
    const found = this.parsed().rows.find((r) => r.dataset.ibCharmRow === key);
    if (!found) throw new Error(`No row ${key}`);
    return found;
  }
}

class FakeApplication {
  static instances: FakeApplication[] = [];
  content = new FakeContent();
  element: { style: Record<string, string> } | null = null;
  closed = 0;
  constructor() {
    FakeApplication.instances.push(this);
  }
  async render(): Promise<this> {
    const html = await this._renderHTML();
    this.content = new FakeContent();
    this.element = { style: {} };
    this._replaceHTML(html, this.content);
    return this;
  }
  close(): Promise<this> {
    this.closed += 1;
    return Promise.resolve(this);
  }
  _renderHTML(): Promise<unknown> {
    return Promise.resolve("");
  }
  _replaceHTML(_result: unknown, _content: FakeContent): void {
    // Replaced by the window.
  }
}

const flush = async () => {
  for (let i = 0; i < 5; i += 1)
    await new Promise((resolve) => setTimeout(resolve, 0));
};

function fakeSettings(stored: unknown) {
  const values = new Map<string, unknown>([
    ["immersive-bastions.charmItems", stored],
  ]);
  const saved: unknown[] = [];
  const settings: WritableSettings = {
    register: () => undefined,
    get: (namespace, key) => values.get(`${namespace}.${key}`),
    set: (namespace, key, value) => {
      saved.push(value);
      values.set(`${namespace}.${key}`, value);
      return Promise.resolve(value);
    },
  };
  return { settings, saved };
}

async function setup(options: { stored?: unknown; confirm?: boolean } = {}) {
  FakeApplication.instances = [];
  const world = fakeWorld();
  const item = new FakeItem({
    type: "feat",
    name: "Homebrew",
    pack: "hb.charms",
  });
  world.documents.set(item.uuid, item);
  const { settings, saved } = fakeSettings(options.stored ?? {});
  const deps: CharmItemsWindowDeps = {
    port: world.port,
    settings,
    confirm: vi.fn(() => Promise.resolve(options.confirm ?? true)),
    onError: vi.fn(),
  };
  createCharmItemsWindow(FakeApplication, deps).open();
  await flush();
  const app = (): FakeApplication => {
    const found = FakeApplication.instances[0];
    if (!found) throw new Error("No window");
    return found;
  };
  return { world, item, saved, deps, app };
}

describe("the charm items window", () => {
  it("shows a row per charm and saves a picked item", async () => {
    // Arrange
    const ctx = await setup();
    const content = ctx.app().content;
    expect(content.innerHTML).toContain(`${T}.builtIn`);

    // Act
    content.field("sanctum").value = ctx.item.uuid;
    content.form.fire("submit");
    await flush();

    // Assert
    expect(ctx.saved).toEqual([{ items: { sanctum: ctx.item.uuid } }]);
    expect(ctx.app().closed).toBe(1);
    expect(ctx.world.notices.at(-1)).toEqual({
      level: "info",
      message: `${T}.saved`,
    });
  });

  it("saves nothing while a row is invalid, and keeps what was typed", async () => {
    const ctx = await setup();
    ctx.app().content.field("heroism").value = "Actor.nope";
    ctx.app().content.form.fire("submit");
    await flush();
    expect(ctx.saved).toEqual([]);
    expect(ctx.app().content.field("heroism")).toMatchObject({
      value: "Actor.nope",
      invalid: true,
    });
  });

  it("fills a row from a dropped item, and empties it with Clear", async () => {
    // Arrange
    const ctx = await setup({ stored: { items: { vitality: "Item.old1" } } });
    const content = ctx.app().content;

    // Act
    const dropped = content
      .row("darkvision")
      .fire("drop", JSON.stringify({ type: "Item", uuid: ctx.item.uuid }));
    content.row("heroism").fire("drop", "not json");
    content.button("clear", "vitality").fire("click");

    // Assert
    expect(dropped).toBe(true);
    expect(content.field("darkvision").value).toBe(ctx.item.uuid);
    expect(content.field("heroism").value).toBe("");
    expect(content.field("vitality").value).toBe("");
    expect(content.row("darkvision").fire("dragover")).toBe(true);
  });

  it("resets to the built-in items after asking, and cancels", async () => {
    const ctx = await setup({ stored: { items: { sanctum: "Item.a" } } });
    ctx.app().content.button("reset").fire("click");
    await flush();
    expect(ctx.saved).toEqual([{}]);
    ctx.app().content.button("cancel").fire("click");
    expect(ctx.app().closed).toBe(1);
  });

  it("keeps the items when the GM says no to the reset", async () => {
    const ctx = await setup({ confirm: false });
    ctx.app().content.button("reset").fire("click");
    await flush();
    expect(ctx.saved).toEqual([]);
  });
});
