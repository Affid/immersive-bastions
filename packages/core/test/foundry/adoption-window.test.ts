import { describe, expect, it, vi } from "vitest";
import {
  applyFields,
  createAdoptionWindow,
  type AdoptionWindowDeps,
} from "../../src/foundry/adoption-window.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import { setHold } from "../../src/foundry/room-store.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

type Listener = (event: { preventDefault(): void }) => void;

class FakeElement {
  readonly listeners = new Map<string, Listener>();
  readonly name: string;
  value: string;
  constructor(name = "", value = "") {
    this.name = name;
    this.value = value;
  }
  addEventListener(event: string, fn: Listener): void {
    this.listeners.set(event, fn);
  }
  fire(event: string): void {
    this.listeners.get(event)?.({ preventDefault: () => undefined });
  }
}

class FakeContent {
  innerHTML = "";
  readonly form = new FakeElement();
  readonly closeButton = new FakeElement();
  private selects: FakeElement[] | undefined;
  private parsedHtml: string | undefined;
  querySelector(selector: string): FakeElement | null {
    if (selector === "form") return this.form;
    return selector.includes("close") ? this.closeButton : null;
  }
  /** The same selects until the HTML changes, as in a page. */
  querySelectorAll(): FakeElement[] {
    if (this.parsedHtml !== this.innerHTML) this.selects = undefined;
    this.parsedHtml = this.innerHTML;
    this.selects ??= [
      ...this.innerHTML.matchAll(
        /<select name="([^"]*)"[^>]*>(.*?)<\/select>/g,
      ),
    ].map(([, name, options]) => {
      const chosen = /<option value="([^"]*)" selected>/.exec(options ?? "");
      return new FakeElement(name, chosen?.[1] ?? "");
    });
    return this.selects;
  }
}

class FakeApplication {
  static last: FakeApplication | undefined;
  content = new FakeContent();
  element: { style: Record<string, string> } | null = null;
  renders = 0;
  closed = 0;
  constructor() {
    FakeApplication.last = this;
  }
  async render(): Promise<this> {
    this.renders += 1;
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

async function setup(
  answer: GmAnswer = { ok: true, value: { done: 1, skipped: 0 } },
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 3, max: 7, order: "craft", paid: false },
  });
  const bastion = await ensureStorage(world, character);
  await setHold(bastion, facility.id, {
    reason: "unrecorded",
    costGp: 7,
    at: 1,
  });
  const askGm = vi.fn(() => Promise.resolve(answer));
  const deps: AdoptionWindowDeps = {
    port: world.port,
    messages: () => [],
    canUserManage: () => true,
    askGm,
    onError: vi.fn(),
  };
  return { world, character, facility, deps, askGm };
}

describe("applyFields", () => {
  it("sends one request per character and tells the GM the count", async () => {
    const { world, character, deps, askGm } = await setup();
    await applyFields(
      [{ name: `o|${character.uuid}|room1|craft`, value: "owner" }],
      deps,
    );
    expect(askGm).toHaveBeenCalledWith("adopt", {
      characterUuid: character.uuid,
      orders: [{ facilityId: "room1", order: "craft", choice: "owner" }],
      cards: [],
      link: [],
      gardens: [],
    });
    expect(world.notices.at(-1)?.message).toContain('"done":"1"');
  });

  it("tells the GM when a character's decisions are refused", async () => {
    const { world, character, deps } = await setup({
      ok: false,
      code: "missing",
    });
    await applyFields([{ name: `o|${character.uuid}|r`, value: "free" }], deps);
    expect(world.notices.map((n) => n.level)).toEqual(["warn", "info"]);
  });
});

describe("createAdoptionWindow", () => {
  it("draws what waits and applies the defaults, then draws again", async () => {
    // Arrange
    const { deps, askGm, facility } = await setup();
    createAdoptionWindow(FakeApplication, deps).open();
    await flush();
    const app = FakeApplication.last;
    if (!app) throw new Error("No window");

    // Act
    app.content.form.fire("submit");
    await flush();

    // Assert
    const [, request] = askGm.mock.calls[0] as unknown as [
      string,
      { orders: unknown[] },
    ];
    expect(request.orders).toEqual([
      { facilityId: facility.id, order: "craft", choice: "owner" },
    ]);
    expect(app.renders).toBe(2);
  });

  it("closes on Close", async () => {
    const { deps } = await setup();
    createAdoptionWindow(FakeApplication, deps).open();
    await flush();
    FakeApplication.last?.content.closeButton.fire("click");
    await flush();
    expect(FakeApplication.last?.closed).toBe(1);
  });

  it("reports an Apply that fails", async () => {
    const { deps, world } = await setup();
    const failing = { ...deps, askGm: () => Promise.reject(new Error("down")) };
    createAdoptionWindow(FakeApplication, failing).open();
    await flush();
    FakeApplication.last?.content.form.fire("submit");
    await flush();
    expect(deps.onError).toHaveBeenCalled();
    expect(world.notices.at(-1)?.level).toBe("error");
  });
});
