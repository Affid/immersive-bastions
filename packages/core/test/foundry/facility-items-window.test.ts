import { describe, expect, it, vi } from "vitest";
import type { FacilityItemData } from "../../src/domain/facility-make.ts";
import type { FacilityStore } from "../../src/foundry/facility-items-store.ts";
import { createFacilityItemsWindow } from "../../src/foundry/facility-items-window.ts";

const T = "immersive-bastions.facilityItems";

type Listener = (event: { preventDefault(): void }) => void;

class FakeElement {
  readonly listeners = new Map<string, Listener>();
  readonly dataset: Record<string, string>;
  readonly value: string;
  checked: boolean;
  disabled = false;
  textContent: string | null = "";
  constructor(
    value = "",
    checked = false,
    dataset: Record<string, string> = {},
  ) {
    this.value = value;
    this.checked = checked;
    this.dataset = dataset;
  }
  addEventListener(event: string, fn: Listener): void {
    this.listeners.set(event, fn);
  }
  fire(event: string): void {
    this.listeners.get(event)?.({ preventDefault: () => undefined });
  }
}

/** Parses the drawn HTML, as it is set, into the elements the window wires. */
class FakeContent {
  private html = "";
  boxes: FakeElement[] = [];
  readonly form = new FakeElement();
  readonly go = new FakeElement("", false, { ibMake: "go" });
  readonly cancel = new FakeElement("", false, { ibMake: "cancel" });
  readonly label = new FakeElement();
  get innerHTML(): string {
    return this.html;
  }
  set innerHTML(html: string) {
    this.html = html;
    this.boxes = [...html.matchAll(/name="make" value="([^"]*)"/g)].map(
      (m) => new FakeElement(m[1] ?? "", true),
    );
    this.go.disabled = html.includes('data-ib-make="go" disabled');
  }
  querySelector(selector: string): FakeElement | null {
    if (selector === "form") return this.form;
    if (selector === '[data-ib-make="go"]') return this.go;
    if (selector === '[data-ib-make="cancel"]') return this.cancel;
    if (selector === "[data-ib-make-label]") return this.label;
    return null;
  }
  querySelectorAll(): FakeElement[] {
    return this.boxes;
  }
}

interface WindowHooks {
  _renderHTML(): Promise<unknown>;
  _replaceHTML(result: unknown, content: FakeContent): void;
}

class FakeApp {
  static last: FakeApp | undefined;
  readonly element = { style: {} as Record<string, string> };
  readonly content = new FakeContent();
  renders = 0;
  closed = 0;
  constructor() {
    FakeApp.last = this;
  }
  async render(): Promise<this> {
    this.renders += 1;
    const hooks = this as unknown as WindowHooks;
    hooks._replaceHTML(await hooks._renderHTML(), this.content);
    return this;
  }
  close(): Promise<void> {
    this.closed += 1;
    return Promise.resolve();
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(present: readonly string[] = [], failMake = false) {
  const made: FacilityItemData[][] = [];
  const have = new Set(present);
  const store: FacilityStore = {
    present: vi.fn(() => Promise.resolve(new Set(have))),
    make: vi.fn((items: readonly FacilityItemData[]) => {
      if (failMake) return Promise.reject(new Error("no compendium"));
      made.push([...items]);
      return Promise.resolve(items.length);
    }),
    dmgActive: () => false,
  };
  const notify = vi.fn();
  const onError = vi.fn();
  const win = createFacilityItemsWindow(FakeApp, {
    port: {
      localize: (key: string, data?: Readonly<Record<string, string>>) =>
        data
          ? `${key}[${Object.entries(data)
              .map(([k, v]) => `${k}=${v}`)
              .join(";")}]`
          : key,
      notify,
    },
    onError,
    names: (kind, subtype) => `${kind} ${subtype}`,
    store,
  });
  return { win, store, made, notify, onError };
}

async function opened(s: ReturnType<typeof setup>): Promise<FakeApp> {
  s.win.open();
  await flush();
  const app = FakeApp.last;
  if (!app) throw new Error("No window");
  return app;
}

describe("the facility maker", () => {
  it("ticks every facility the compendium doesn't hold yet", async () => {
    // Act
    const app = await opened(setup(["special:smithy"]));

    // Assert
    expect(app.content.boxes).toHaveLength(34);
    expect(app.content.boxes.map((b) => b.value)).not.toContain(
      "special:smithy",
    );
    expect(app.content.innerHTML).toContain(`${T}.make[count=34]`);
  });

  it("makes only the ticked ones, named by dnd5e, then says how many", async () => {
    // Arrange
    const s = setup();
    const app = await opened(s);
    for (const box of app.content.boxes)
      box.checked = ["special:pub", "basic:kitchen"].includes(box.value);

    // Act
    app.content.form.fire("submit");
    await flush();
    await flush();

    // Assert
    const items = s.made[0] ?? [];
    expect(items.map((i) => i.name)).toEqual(["special pub", "basic kitchen"]);
    expect(items[0]?.system).toMatchObject({
      description: {
        value: "<p>immersive-bastions.guide.about.pub</p>",
      },
    });
    expect(items[1]?.system).toMatchObject({
      description: { value: "<p>immersive-bastions.guide.about.basic</p>" },
    });
    expect(s.notify).toHaveBeenCalledWith(
      "info",
      `${T}.made[count=2;pack=${T}.pack]`,
    );
    expect(app.renders).toBe(2);
  });

  it("keeps the Make button's count with the ticks, and off at none", async () => {
    // Arrange
    const app = await opened(setup());
    const [first] = app.content.boxes;

    // Act
    for (const box of app.content.boxes) box.checked = false;
    first?.fire("change");

    // Assert
    expect(app.content.label.textContent).toBe(`${T}.make[count=0]`);
    expect(app.content.go.disabled).toBe(true);
  });

  it("reports a failure and makes nothing more", async () => {
    // Arrange
    const s = setup([], true);
    const app = await opened(s);

    // Act
    app.content.form.fire("submit");
    await flush();
    await flush();

    // Assert
    expect(s.onError).toHaveBeenCalled();
    expect(s.notify).toHaveBeenCalledWith("error", `${T}.failed`);
  });

  it("closes on Cancel", async () => {
    // Arrange
    const app = await opened(setup());

    // Act
    app.content.cancel.fire("click");

    // Assert
    expect(app.closed).toBe(1);
  });
});
