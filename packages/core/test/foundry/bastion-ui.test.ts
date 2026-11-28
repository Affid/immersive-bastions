import { describe, expect, it, vi } from "vitest";
import { createBastionUi } from "../../src/foundry/bastion-ui.ts";
import {
  createBastionWindows,
  type TabPart,
} from "../../src/foundry/bastion-window.ts";
import type { ApplicationBase } from "../../src/foundry/console-window.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

type Listener = (...args: never[]) => unknown;
type Call = (...args: unknown[]) => unknown;

class FakeApplication {
  static instances: FakeApplication[] = [];
  element = null;
  renders = 0;
  tab = "";
  constructor() {
    FakeApplication.instances.push(this);
  }
  render(): Promise<this> {
    this.renders += 1;
    return Promise.resolve(this);
  }
}

function setup(canManage = true) {
  FakeApplication.instances = [];
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  world.documents.set(character.uuid, character);
  world.documents.set("Item.x", { type: "weapon" });
  world.documents.set("Compendium.world.heroes.Actor.abc", {
    type: "character",
  });
  const listeners = new Map<string, Listener[]>();
  const part: TabPart<object> = {
    tab: "overview",
    html: () => "",
    wire: vi.fn(),
  };
  const ui = createBastionUi({
    hooks: {
      on: (hook: string, fn: Listener) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn]);
        return 1;
      },
    },
    applicationBase: () => FakeApplication as unknown as ApplicationBase,
    deps: { port: world.port, onError: vi.fn(), canManage: () => canManage },
    windows: (base, deps) => createBastionWindows(base, deps, [part]),
  });
  ui.install();
  const fire = (hook: string) => {
    for (const fn of listeners.get(hook) ?? []) (fn as Call)();
  };
  return { ui, character, fire };
}

describe("createBastionUi", () => {
  it("opens a character's window for its owner or a GM, on a known tab", () => {
    const { ui, character } = setup();

    expect(ui.open(character.uuid, "rooms")).toBe(true);
    expect(ui.open(character.uuid, "history")).toBe(true);
    expect(FakeApplication.instances).toHaveLength(1);
  });

  it("refuses other users, and uuids that aren't characters", () => {
    expect(setup(false).ui.open("Actor.any")).toBe(false);
    const { ui } = setup();
    expect(ui.open("Item.x")).toBe(false);
    expect(ui.open("Compendium.world.heroes.Actor.abc")).toBe(false);
    expect(ui.open("Actor.missing")).toBe(false);
  });

  it("draws open windows again as documents change", async () => {
    const { ui, character, fire } = setup();
    ui.open(character.uuid);

    fire("updateItem");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(FakeApplication.instances[0]?.renders).toBe(2);
  });
});
