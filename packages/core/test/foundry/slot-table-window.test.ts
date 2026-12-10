import { describe, expect, it, vi } from "vitest";
import type { WritableSettings } from "../../src/foundry/gm-state.ts";
import {
  createSlotTableWindow,
  type SlotTableWindowDeps,
} from "../../src/foundry/slot-table-window.ts";
import { fakeWorld } from "../fakes.ts";

const T = "immersive-bastions.slotTable";
const SPECIAL = "DND5E.FACILITY.Types.Special";

type Listener = (event: { preventDefault(): void }) => void;

class FakeElement {
  readonly listeners = new Map<string, Listener>();
  readonly dataset: Record<string, string>;
  readonly name: string;
  value: string;
  readonly invalid: boolean;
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
  focus(): void {
    this.focused += 1;
  }
  /** Fires the event; true when the handler stopped the browser's default. */
  fire(event: string): boolean {
    let prevented = false;
    this.listeners.get(event)?.({
      preventDefault: () => {
        prevented = true;
      },
    });
    return prevented;
  }
}

/** The drawn HTML's form, fields and buttons, as the window finds them. */
class FakeContent {
  innerHTML = "";
  readonly form = new FakeElement();
  private made: { fields: FakeElement[]; buttons: FakeElement[] } | undefined;
  private parsedHtml: string | undefined;
  /** The same controls until the HTML changes, as in a page. */
  private parsed() {
    if (this.parsedHtml !== this.innerHTML) this.made = undefined;
    this.parsedHtml = this.innerHTML;
    this.made ??= {
      fields: [...this.innerHTML.matchAll(/<input[^>]*>/g)].map(
        ([tag]) =>
          new FakeElement({
            name: /name="([^"]*)"/.exec(tag)?.[1] ?? "",
            value: /value="([^"]*)"/.exec(tag)?.[1] ?? "",
            invalid: tag.includes(`aria-invalid="true"`),
          }),
      ),
      buttons: [...this.innerHTML.matchAll(/data-ib-slot="([^"]*)"/g)].map(
        (m) => new FakeElement({ dataset: { ibSlot: m[1] ?? "" } }),
      ),
    };
    return this.made;
  }
  querySelector(selector: string): FakeElement | null {
    if (selector === "form") return this.innerHTML ? this.form : null;
    const { fields } = this.parsed();
    if (selector === `[aria-invalid="true"]`)
      return fields.find((f) => f.invalid) ?? null;
    return selector === "input" ? (fields[0] ?? null) : null;
  }
  querySelectorAll(selector: string): FakeElement[] {
    const { fields, buttons } = this.parsed();
    if (selector === "input[name]") return fields;
    return selector === "[data-ib-slot]" ? buttons : [];
  }
  field(name: string): FakeElement {
    const found = this.parsed().fields.find((f) => f.name === name);
    if (!found) throw new Error(`No field ${name}`);
    return found;
  }
  button(action: string): FakeElement {
    const found = this.parsed().buttons.find(
      (b) => b.dataset.ibSlot === action,
    );
    if (!found) throw new Error(`No button ${action}`);
    return found;
  }
}

class FakeApplication {
  static instances: FakeApplication[] = [];
  static options: unknown;
  content = new FakeContent();
  element: { style: Record<string, string> } | null = null;
  renders = 0;
  fronted = 0;
  closed = 0;
  constructor(options?: unknown) {
    FakeApplication.options = options;
    FakeApplication.instances.push(this);
  }
  async render(): Promise<this> {
    this.renders += 1;
    const html = await this._renderHTML();
    this.content = new FakeContent();
    this.element = { style: {} };
    this._replaceHTML(html, this.content);
    return this;
  }
  bringToFront(): void {
    this.fronted += 1;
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

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeSettings(stored: unknown): WritableSettings & {
  readonly saved: unknown[];
} {
  const values = new Map<string, unknown>([
    ["immersive-bastions.slotTable", stored],
  ]);
  const saved: unknown[] = [];
  return {
    saved,
    register: () => undefined,
    get: (namespace, key) => values.get(`${namespace}.${key}`),
    set: (namespace, key, value) => {
      saved.push(value);
      values.set(`${namespace}.${key}`, value);
      return Promise.resolve(value);
    },
  };
}

async function setup(options: { stored?: unknown; confirm?: boolean } = {}) {
  FakeApplication.instances = [];
  const world = fakeWorld();
  const settings = fakeSettings(options.stored ?? {});
  const deps: SlotTableWindowDeps = {
    port: world.port,
    settings,
    subtypes: () => ({
      barrack: `${SPECIAL}.Barrack`,
      pub: `${SPECIAL}.Pub`,
      archive: `${SPECIAL}.Archive`,
    }),
    confirm: vi.fn(() => Promise.resolve(options.confirm ?? true)),
    onError: vi.fn(),
  };
  const slotTable = createSlotTableWindow(FakeApplication, deps);
  slotTable.open();
  await flush();
  const app = (): FakeApplication => {
    const found = FakeApplication.instances[0];
    if (!found) throw new Error("No window");
    return found;
  };
  return { world, settings, deps, slotTable, app };
}

/** Empties every field, then types the given values. */
function type(app: FakeApplication, values: Record<string, string>): void {
  for (const field of app.content.querySelectorAll("input[name]"))
    field.value = values[field.name] ?? "";
}

describe("createSlotTableWindow", () => {
  it("opens one window, in front, with the rules' numbers when nothing is saved", async () => {
    // Arrange
    const { slotTable, app } = await setup();

    // Act
    slotTable.open();
    await flush();

    // Assert
    expect(FakeApplication.instances).toHaveLength(1);
    expect(app().fronted).toBe(2);
    expect(app().content.field("barrack.vast.defenders").value).toBe("25");
    expect(app().content.field("pub.vast.hirelings").value).toBe("4");
    expect(app().content.field("pub.vast.defenders").value).toBe("");
    expect(app().element?.style.maxHeight).toBe("calc(100vh - 32px)");
  });

  it("shows a row per type dnd5e knows and per type only the saved table has", async () => {
    const { app } = await setup({
      stored: { table: { zoo: { roomy: { hirelings: 2, defenders: null } } } },
    });

    const html = app().content.innerHTML;

    expect(html).toContain(`<th scope="row">${SPECIAL}.Pub</th>`);
    expect(html).toContain(`<th scope="row">zoo</th>`);
    expect(app().content.field("zoo.roomy.hirelings").value).toBe("2");
    expect(app().content.field("pub.vast.hirelings").value).toBe("");
  });

  it("saves the typed table, says so and closes", async () => {
    // Arrange
    const { world, settings, app } = await setup();
    type(app(), { "pub.vast.hirelings": "3", "barrack.vast.defenders": "20" });

    // Act
    const prevented = app().content.form.fire("submit");
    await flush();

    // Assert
    expect(prevented).toBe(true);
    expect(settings.saved).toEqual([
      {
        table: {
          pub: { vast: { hirelings: 3, defenders: null } },
          barrack: { vast: { hirelings: null, defenders: 20 } },
        },
      },
    ]);
    expect(world.notices.at(-1)).toEqual({
      level: "info",
      message: `${T}.saved`,
    });
    expect(app().closed).toBe(1);
  });

  it("saves nothing while a field is invalid, marks it, keeps what was typed and warns", async () => {
    // Arrange
    const { world, settings, app } = await setup();
    type(app(), { "pub.vast.hirelings": "13", "archive.roomy.hirelings": "2" });

    // Act
    app().content.form.fire("submit");
    await flush();

    // Assert
    expect(settings.saved).toEqual([]);
    expect(world.notices.at(-1)).toEqual({
      level: "warn",
      message: `${T}.invalid`,
    });
    expect(app().closed).toBe(0);
    const content = app().content;
    expect(content.field("pub.vast.hirelings").invalid).toBe(true);
    expect(content.field("pub.vast.hirelings").value).toBe("13");
    expect(content.field("archive.roomy.hirelings").value).toBe("2");
    expect(content.field("archive.roomy.hirelings").invalid).toBe(false);
    expect(content.field("pub.vast.hirelings").focused).toBe(1);
  });

  it("starts again from the saved table when opened after a refused save", async () => {
    const { slotTable, app } = await setup();
    type(app(), { "pub.vast.hirelings": "x" });
    app().content.form.fire("submit");
    await flush();

    slotTable.open();
    await flush();

    expect(app().content.field("pub.vast.hirelings").value).toBe("4");
    expect(app().content.innerHTML).not.toContain("aria-invalid");
  });

  it("resets to the rules after asking, and draws the rules' numbers", async () => {
    // Arrange
    const { settings, deps, app } = await setup({
      stored: { table: { pub: { vast: { hirelings: 2, defenders: null } } } },
    });
    expect(app().content.field("pub.vast.hirelings").value).toBe("2");

    // Act
    app().content.button("reset").fire("click");
    await flush();

    // Assert
    expect(deps.confirm).toHaveBeenCalledWith(
      `${T}.confirm.title`,
      `${T}.confirm.text`,
    );
    expect(settings.saved).toEqual([{}]);
    expect(app().content.field("pub.vast.hirelings").value).toBe("4");
    expect(app().closed).toBe(0);
    expect(app().content.querySelector("input")?.focused).toBe(1);
  });

  it("keeps the table when the GM says no to the reset", async () => {
    const { settings, app } = await setup({ confirm: false });
    const renders = app().renders;

    app().content.button("reset").fire("click");
    await flush();

    expect(settings.saved).toEqual([]);
    expect(app().renders).toBe(renders);
  });

  it("closes on Cancel without saving", async () => {
    const { settings, app } = await setup();

    app().content.button("cancel").fire("click");
    await flush();

    expect(settings.saved).toEqual([]);
    expect(app().closed).toBe(1);
  });

  it("reports a save that fails, and stays open", async () => {
    // Arrange
    const { world, settings, deps, app } = await setup();
    const error = new Error("no permission");
    settings.set = () => Promise.reject(error);

    // Act
    app().content.form.fire("submit");
    await flush();

    // Assert
    expect(deps.onError).toHaveBeenCalledWith(error);
    expect(world.notices.at(-1)).toEqual({
      level: "error",
      message: `${T}.failed`,
    });
    expect(app().closed).toBe(0);
  });

  it("saves once when Save is pressed again while saving", async () => {
    const { settings, app } = await setup();

    app().content.form.fire("submit");
    app().content.form.fire("submit");
    await flush();

    expect(settings.saved).toHaveLength(1);
  });
});
