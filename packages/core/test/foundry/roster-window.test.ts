import { describe, expect, it, vi } from "vitest";
import { PRESENT } from "../../src/domain/turn-mode.ts";
import {
  createRosterWindows,
  type RosterWindowDeps,
} from "../../src/foundry/roster-window.ts";
import {
  characterWithFacility,
  FakeActor,
  fakeWorld,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

interface FakeEvent {
  defaultPrevented: boolean;
  stopped: boolean;
  data: Map<string, string>;
  preventDefault(): void;
  stopPropagation(): void;
  dataTransfer: { setData(type: string, value: string): void };
}

function fakeEvent(): FakeEvent {
  const event: FakeEvent = {
    defaultPrevented: false,
    stopped: false,
    data: new Map(),
    preventDefault: () => {
      event.defaultPrevented = true;
    },
    stopPropagation: () => {
      event.stopped = true;
    },
    dataTransfer: {
      setData: (type, value) => event.data.set(type, value),
    },
  };
  return event;
}

class FakeControl {
  readonly listeners = new Map<string, (event: FakeEvent) => void>();
  value = "";
  readonly dataset: Record<string, string>;
  constructor(dataset: Record<string, string>) {
    this.dataset = dataset;
  }
  addEventListener(event: string, fn: (event: FakeEvent) => void): void {
    this.listeners.set(event, fn);
  }
  fire(event: string, e: FakeEvent = fakeEvent()): FakeEvent {
    this.listeners.get(event)?.(e);
    return e;
  }
}

/** Parses the drawn HTML for the controls the window wires. */
class FakeContent {
  innerHTML = "";
  readonly style: Record<string, string> = {};
  private readonly made = new Map<string, FakeControl[]>();
  querySelectorAll(selector: string): FakeControl[] {
    const attr = /\[data-ib-([a-z]+)\]/.exec(selector)?.[1] ?? "";
    const cached = this.made.get(attr);
    if (cached) return cached;
    const key = `ib${attr.charAt(0).toUpperCase()}${attr.slice(1)}`;
    const found = [
      ...this.innerHTML.matchAll(new RegExp(`data-ib-${attr}="([^"]*)"`, "g")),
    ].map((m) => new FakeControl({ [key]: m[1] ?? "" }));
    this.made.set(attr, found);
    return found;
  }
  control(attr: string, value: string): FakeControl {
    const key = `ib${attr.charAt(0).toUpperCase()}${attr.slice(1)}`;
    const found = this.querySelectorAll(`[data-ib-${attr}]`).find(
      (c) => c.dataset[key] === value,
    );
    if (!found) throw new Error(`No control ${attr}=${value}`);
    return found;
  }
}

class FakeApplication {
  static instances: FakeApplication[] = [];
  content = new FakeContent();
  element: { style: Record<string, string> } | null = null;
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
    this.content = new FakeContent();
    this.element = { style: {} };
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
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function staff(world: FakeWorld, owner: FakeActor, name: string): FakeActor {
  const actor = new FakeActor({
    name,
    type: "npc",
    flags: { [M]: { ownerUuid: owner.uuid, role: "hireling" } },
  });
  world.actors.push(actor);
  world.documents.set(actor.uuid, actor);
  return actor;
}

function setup(confirm = true) {
  FakeApplication.instances = [];
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  const a = staff(world, character, "Alden");
  const c = staff(world, character, "Corvin");
  facility.system.hirelings = { value: [a.uuid], max: 1 };
  const garden = character.addItem({
    name: "Garden",
    type: "facility",
    system: {
      type: { value: "special", subtype: "garden" },
      hirelings: { value: [c.uuid], max: 2 },
    },
  });
  const deps: RosterWindowDeps = {
    port: world.port,
    isGM: () => false,
    canManage: () => true,
    presence: () => PRESENT,
    gmOnline: () => true,
    userOwns: () => true,
    confirm: vi.fn(() => Promise.resolve(confirm)),
    onError: vi.fn(),
  };
  const windows = createRosterWindows(FakeApplication, deps);
  return { world, character, smithy: facility, garden, a, c, deps, windows };
}

const hirelings = (item: { system: Record<string, unknown> }): unknown =>
  (item.system.hirelings as { value: unknown }).value;

async function opened(s: ReturnType<typeof setup>): Promise<FakeApplication> {
  s.windows.open(s.character);
  await flush();
  const app = FakeApplication.instances[0];
  if (!app) throw new Error("No window");
  return app;
}

describe("createRosterWindows", () => {
  it("opens one window per character and brings it to the front", async () => {
    // Arrange
    const s = setup();

    // Act
    const app = await opened(s);
    s.windows.open(s.character);
    await flush();

    // Assert
    expect(FakeApplication.instances).toHaveLength(1);
    expect(app.options.id).toBe(`${M}-roster-${s.character.id}`);
    expect(app.fronted).toBe(2);
    expect(app.content.innerHTML).toContain("Alden");
  });

  it("moves a hireling chosen in a Move to list", async () => {
    // Arrange: Alden's Smithy is full; the Garden has space
    const s = setup();
    const app = await opened(s);
    const select = app.content.control("move", `${s.smithy.id}:0`);

    // Act
    select.value = `move:${s.garden.id}`;
    select.fire("change");
    await flush();

    // Assert
    expect(hirelings(s.smithy)).toEqual([]);
    expect(hirelings(s.garden)).toEqual([s.c.uuid, s.a.uuid]);
  });

  it("swaps through the list, and warns when a move is refused", async () => {
    // Arrange
    const s = setup();
    const app = await opened(s);
    const select = app.content.control("move", `${s.garden.id}:0`);

    // Act: Corvin swaps with Alden; then a stale choice
    select.value = `swap:${s.smithy.id}:0`;
    select.fire("change");
    await flush();
    select.value = `swap:${s.smithy.id}:0`;
    select.fire("change");
    await flush();

    // Assert
    expect(hirelings(s.smithy)).toEqual([s.c.uuid]);
    expect(hirelings(s.garden)).toEqual([s.a.uuid]);
    expect(s.world.notices.at(-1)).toMatchObject({ level: "warn" });
  });

  it("ignores an empty or broken choice", async () => {
    const s = setup();
    const app = await opened(s);
    const select = app.content.control("move", `${s.smithy.id}:0`);

    select.value = "";
    select.fire("change");
    select.value = "teleport:x";
    select.fire("change");
    await flush();

    expect(hirelings(s.smithy)).toEqual([s.a.uuid]);
  });

  it("dismisses after confirmation, and not without it", async () => {
    // Arrange
    const kept = setup(false);
    const keptApp = await opened(kept);
    const gone = setup(true);
    const goneApp = await opened(gone);

    // Act
    keptApp.content
      .control("dismiss", `${kept.smithy.id}:hirelings:0`)
      .fire("click");
    goneApp.content
      .control("dismiss", `${gone.smithy.id}:hirelings:0`)
      .fire("click");
    await flush();

    // Assert
    expect(hirelings(kept.smithy)).toEqual([kept.a.uuid]);
    expect(hirelings(gone.smithy)).toEqual([]);
    expect(gone.a.getFlag(M, "status")).toBe("departed");
  });

  it("dismisses staff without a room", async () => {
    // Arrange: a creature lost in an attack
    const s = setup();
    const wolf = new FakeActor({
      name: "Wolf",
      type: "npc",
      flags: {
        [M]: { ownerUuid: s.character.uuid, role: "creature", status: "dead" },
      },
    });
    s.world.actors.push(wolf);
    s.world.documents.set(wolf.uuid, wolf);
    const app = await opened(s);

    // Act
    app.content.control("unplaced", "0").fire("click");
    await flush();

    // Assert
    expect(wolf.getFlag(M, "status")).toBe("departed");
  });

  it("moves a hireling dragged onto a room with space", async () => {
    // Arrange
    const s = setup();
    const app = await opened(s);
    const row = app.content.control("entry", `${s.smithy.id}:0`);
    const room = app.content.control("room", s.garden.id);

    // Act
    const start = row.fire("dragstart");
    const over = room.fire("dragover");
    room.fire("drop");
    await flush();

    // Assert
    expect(start.data.size).toBe(1);
    expect(over.defaultPrevented).toBe(true);
    expect(hirelings(s.garden)).toEqual([s.c.uuid, s.a.uuid]);
  });

  it("swaps with the person a hireling is dropped on in a full room", async () => {
    // Arrange: fill the Garden, then drag Corvin onto Alden
    const s = setup();
    const extra = staff(s.world, s.character, "Brina");
    s.garden.system.hirelings = { value: [s.c.uuid, extra.uuid], max: 2 };
    const app = await opened(s);

    // Act
    app.content.control("entry", `${s.garden.id}:0`).fire("dragstart");
    const drop = app.content.control("entry", `${s.smithy.id}:0`).fire("drop");
    await flush();

    // Assert
    expect(drop.stopped).toBe(true);
    expect(hirelings(s.smithy)).toEqual([s.c.uuid]);
    expect(hirelings(s.garden)).toEqual([s.a.uuid, extra.uuid]);
  });

  it("warns when a hireling is dropped on a full room", async () => {
    const s = setup();
    const app = await opened(s);

    app.content.control("entry", `${s.garden.id}:0`).fire("dragstart");
    app.content.control("room", s.smithy.id).fire("drop");
    await flush();

    expect(hirelings(s.smithy)).toEqual([s.a.uuid]);
    expect(s.world.notices.at(-1)?.level).toBe("warn");
  });

  it("ignores drops when nothing of its own is being dragged", async () => {
    const s = setup();
    const app = await opened(s);
    // A drag of ours that was cancelled
    const row = app.content.control("entry", `${s.smithy.id}:0`);
    row.fire("dragstart");
    row.fire("dragend");

    const over = app.content.control("room", s.garden.id).fire("dragover");
    app.content.control("room", s.garden.id).fire("drop");
    await flush();

    expect(over.defaultPrevented).toBe(false);
    expect(hirelings(s.garden)).toEqual([s.c.uuid]);
  });

  it("disbands the army after confirmation", async () => {
    // Arrange
    const s = setup();
    const army = new FakeActor({
      name: "Army",
      type: "npc",
      flags: { [M]: { ownerUuid: s.character.uuid, role: "army" } },
    });
    s.world.actors.push(army);
    await s.smithy.setFlag(M, "army", {
      actorId: army.id,
      guards: 10,
      horses: 0,
    });
    const app = await opened(s);

    // Act
    app.content.control("disband", s.smithy.id).fire("click");
    await flush();

    // Assert
    expect(s.smithy.getFlag(M, "army")).toBeUndefined();
    expect(army.getFlag(M, "status")).toBe("departed");
  });

  it("lets the GM record the army's losses", async () => {
    // Arrange
    const s = setup();
    const gmDeps = { ...s.deps, isGM: () => true };
    const windows = createRosterWindows(FakeApplication, gmDeps);
    const army = new FakeActor({
      name: "Army",
      type: "npc",
      flags: { [M]: { ownerUuid: s.character.uuid, role: "army" } },
    });
    s.world.actors.push(army);
    await s.smithy.setFlag(M, "army", {
      actorId: army.id,
      guards: 10,
      horses: 0,
    });
    FakeApplication.instances = [];
    windows.open(s.character);
    await flush();
    const app = FakeApplication.instances[0];
    const field = app?.content.control("guards", s.smithy.id);

    // Act
    if (field) field.value = "7";
    field?.fire("change");
    await flush();

    // Assert
    expect(s.smithy.getFlag(M, "army")).toMatchObject({ guards: 7 });
  });

  it("redraws open windows on refresh", async () => {
    const s = setup();
    const app = await opened(s);
    const before = app.renders;

    s.windows.refresh();
    await flush();

    expect(app.renders).toBeGreaterThan(before);
  });
});
