import { describe, expect, it, vi } from "vitest";
import { PRESENT } from "../../src/domain/turn-mode.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import {
  staffPart,
  type RosterWindowDeps,
} from "../../src/foundry/roster-panel.ts";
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

/** A drag from outside the window, carrying Foundry's plain text data. */
function foreign(text: string): FakeEvent {
  const event = fakeEvent();
  return Object.assign(event, {
    dataTransfer: {
      ...event.dataTransfer,
      types: ["text/plain"],
      getData: (type: string) => (type === "text/plain" ? text : ""),
    },
  });
}

class FakeControl {
  readonly listeners = new Map<string, (event: FakeEvent) => void>();
  value = "";
  disabled = false;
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
    askGm: vi.fn(() => Promise.resolve<GmAnswer>({ ok: true, value: "hired" })),
  };
  return { world, character, smithy: facility, garden, a, c, deps };
}

const AWAY = { away: true, canCommunicate: false, outOfCommission: false };

/** A Menagerie with one of the character's creatures, and its shield's key. */
function menagerieWithWolf(s: ReturnType<typeof setup>) {
  const wolf = new FakeActor({
    name: "Wolf",
    type: "npc",
    flags: { [M]: { ownerUuid: s.character.uuid, role: "creature" } },
  });
  s.world.actors.push(wolf);
  s.world.documents.set(wolf.uuid, wolf);
  const menagerie = s.character.addItem({
    name: "Menagerie",
    type: "facility",
    system: {
      type: { value: "special", subtype: "menagerie" },
      defenders: { value: [wolf.uuid], max: 16 },
    },
  });
  return { wolf, key: `${menagerie.id}:defenders:0` };
}

const hirelings = (item: { system: Record<string, unknown> }): unknown =>
  (item.system.hirelings as { value: unknown }).value;

/** The Staff tab as the Bastion window draws it, drawn again on render. */
interface Host {
  content: FakeContent;
  renders: number;
  render(): Promise<Host>;
}

async function opened(s: ReturnType<typeof setup>): Promise<Host> {
  const host: Host = {
    content: new FakeContent(),
    renders: 0,
    render: () => {
      host.renders += 1;
      draw();
      return Promise.resolve(host);
    },
  };
  const draw = (): void => {
    host.content = new FakeContent();
    host.content.innerHTML = staffPart.html(s.character, s.deps, (k, d) =>
      s.deps.port.localize(k, d),
    );
    staffPart.wire(
      host.content as unknown as Element,
      host,
      s.character,
      s.deps,
    );
  };
  draw();
  await flush();
  return host;
}

describe("staffPart", () => {
  it("draws each room's people", async () => {
    const s = setup();

    const app = await opened(s);

    expect(app.content.innerHTML).toContain("Alden");
    expect(app.content.innerHTML).toContain("Corvin");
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

  it("places a hireling with no facility chosen in its Move to list", async () => {
    // Arrange
    const s = setup();
    const loose = staff(s.world, s.character, "Edda");
    const app = await opened(s);
    const select = app.content.control("place", "0");

    // Act
    select.value = s.garden.id;
    select.fire("change");
    await flush();

    // Assert
    expect(hirelings(s.garden)).toEqual([s.c.uuid, loose.uuid]);
  });

  it("places a hireling with no facility dragged onto one with a free place", async () => {
    // Arrange
    const s = setup();
    const loose = staff(s.world, s.character, "Edda");
    const app = await opened(s);
    const row = app.content.control("loose", "0");
    const room = app.content.control("room", s.garden.id);

    // Act
    row.fire("dragstart");
    const over = room.fire("dragover");
    room.fire("drop");
    await flush();

    // Assert
    expect(over.defaultPrevented).toBe(true);
    expect(hirelings(s.garden)).toEqual([s.c.uuid, loose.uuid]);
  });

  it("warns when a hireling with no facility is dropped on a full one, or the list is stale", async () => {
    // Arrange
    const s = setup();
    staff(s.world, s.character, "Edda");
    const app = await opened(s);

    // Act: dropped on a person of the full Smithy; then a list naming no room
    app.content.control("loose", "0").fire("dragstart");
    app.content.control("entry", `${s.smithy.id}:0`).fire("drop");
    await flush();
    const select = app.content.control("place", "0");
    select.value = "nowhere";
    select.fire("change");
    await flush();

    // Assert
    expect(hirelings(s.smithy)).toEqual([s.a.uuid]);
    expect(s.world.notices.map((n) => n.message)).toEqual([
      "immersive-bastions.roster.outcome.full",
      "immersive-bastions.roster.outcome.gone",
    ]);
  });

  it("asks the GM's client to hire for a free place", async () => {
    // Arrange: the Garden has a free place
    const s = setup();
    const app = await opened(s);

    // Act
    app.content.control("hire", s.garden.id).fire("click");
    await flush();

    // Assert
    expect(s.deps.askGm).toHaveBeenCalledWith("staffAdd", {
      characterUuid: s.character.uuid,
      roomId: s.garden.id,
    });
    expect(s.world.notices).toEqual([]);
    expect(app.renders).toBe(0);
  });

  it("hires for every free place of a facility at the GM's one press", async () => {
    // Arrange: the Garden has two free places
    const s = setup();
    s.garden.system.hirelings = { value: [], max: 2 };
    const app = await opened({ ...s, deps: { ...s.deps, isGM: () => true } });

    // Act
    app.content.control("staff", s.garden.id).fire("click");
    await flush();
    await flush();

    // Assert: one request per place, each through the GM's client
    expect(s.deps.askGm).toHaveBeenCalledTimes(2);
    expect(s.deps.askGm).toHaveBeenCalledWith("staffAdd", {
      characterUuid: s.character.uuid,
      roomId: s.garden.id,
    });
  });

  it("stops hiring for every free place at the first refusal", async () => {
    // Arrange: two free places; the GM's client answers that it's full
    const s = setup();
    s.garden.system.hirelings = { value: [], max: 2 };
    const askGm = vi.fn(() =>
      Promise.resolve<GmAnswer>({ ok: true, value: "full" }),
    );
    const deps = { ...s.deps, isGM: () => true, askGm };
    const app = await opened({ ...s, deps });

    // Act
    app.content.control("staff", s.garden.id).fire("click");
    await flush();
    await flush();

    // Assert
    expect(askGm).toHaveBeenCalledTimes(1);
    expect(s.world.notices.map((n) => n.message)).toEqual([
      "immersive-bastions.roster.outcome.full",
    ]);
  });

  it("warns in the roster's words, or the request's, when a hire is refused", async () => {
    // Arrange: the GM's client answers three ways
    const s = setup();
    const answers: GmAnswer[] = [
      { ok: true, value: "full" },
      { ok: false, code: "no-gm" },
      { ok: true, value: "<b>odd</b>" },
    ];
    const deps = {
      ...s.deps,
      askGm: vi.fn(() =>
        Promise.resolve<GmAnswer>(answers.shift() ?? { ok: true }),
      ),
    };
    const app = await opened({ ...s, deps });

    // Act
    for (let i = 0; i < 3; i++) {
      app.content.control("hire", s.garden.id).fire("click");
      await flush();
    }

    // Assert
    expect(s.world.notices.map((n) => n.message)).toEqual([
      "immersive-bastions.roster.outcome.full",
      'immersive-bastions.gm.refused.no-gm {"facility":""}',
      "immersive-bastions.roster.outcome.gone",
    ]);
    expect(app.renders).toBe(3);
  });

  it("lists the NPCs that could take a free place, and asks to add the one picked", async () => {
    // Arrange: Alden works here already; Mod is one of the module's actors
    const s = setup();
    const form = vi.fn(() => Promise.resolve({ actor: "Actor.zed" }));
    const npcs = () => [
      { uuid: "Actor.zed", name: "Zed", staff: false },
      { uuid: s.a.uuid, name: "Alden", staff: false },
      { uuid: "Actor.mod", name: "Mod", staff: true },
      { uuid: "Actor.amy", name: "<i>Amy</i>", staff: false },
    ];
    const app = await opened({ ...s, deps: { ...s.deps, npcs, form } });

    // Act
    app.content.control("add", s.garden.id).fire("click");
    await flush();

    // Assert
    const [title, content, ok, width] = form.mock.calls[0] as unknown as [
      string,
      string,
      string,
      number,
    ];
    expect(title).toBe('immersive-bastions.roster.add.in {"room":"Garden"}');
    expect(ok).toBe("immersive-bastions.roster.add.confirm");
    // Wide enough for an NPC's whole name in the list.
    expect(width).toBeGreaterThanOrEqual(360);
    expect(content).toContain(
      '<option value="Actor.amy">&lt;i&gt;Amy&lt;/i&gt;</option><option value="Actor.zed">Zed</option></select>',
    );
    expect(content).not.toContain("Alden");
    expect(content).not.toContain("Mod");
    expect(s.deps.askGm).toHaveBeenCalledWith("staffAdd", {
      characterUuid: s.character.uuid,
      roomId: s.garden.id,
      actorUuid: "Actor.zed",
    });
  });

  it("adds nobody when the dialog is closed or names someone not listed, and says when nobody can be added", async () => {
    // Arrange
    const s = setup();
    const picks = [null, { actor: "Actor.stranger" }];
    const form = vi.fn(() => Promise.resolve(picks.shift() ?? null));
    let listed = [{ uuid: "Actor.zed", name: "Zed", staff: false }];
    const deps = { ...s.deps, npcs: () => listed, form };
    const app = await opened({ ...s, deps });
    const add = app.content.control("add", s.garden.id);

    // Act
    add.fire("click");
    await flush();
    add.fire("click");
    await flush();
    listed = [];
    add.fire("click");
    await flush();

    // Assert
    expect(form).toHaveBeenCalledTimes(2);
    expect(s.deps.askGm).not.toHaveBeenCalled();
    expect(s.world.notices).toEqual([
      { level: "info", message: "immersive-bastions.roster.add.none" },
    ]);
  });

  it("asks to add an actor dropped from the Actors directory or a compendium", async () => {
    // Arrange: Foundry's drag data, as plain text
    const s = setup();
    const app = await opened(s);
    const room = app.content.control("room", s.garden.id);
    const uuid = "Compendium.dnd5e.actors24.Actor.abc";

    // Act
    const over = room.fire("dragover", foreign(""));
    const drop = room.fire(
      "drop",
      foreign(JSON.stringify({ type: "Actor", uuid })),
    );
    await flush();

    // Assert
    expect(over.defaultPrevented).toBe(true);
    expect(drop.defaultPrevented).toBe(true);
    expect(s.deps.askGm).toHaveBeenCalledWith("staffAdd", {
      characterUuid: s.character.uuid,
      roomId: s.garden.id,
      actorUuid: uuid,
    });
  });

  it("ignores a drop that isn't an actor, and warns when the facility has no free place", async () => {
    // Arrange
    const s = setup();
    const app = await opened(s);
    const actor = JSON.stringify({ type: "Actor", uuid: "Actor.cook" });

    // Act
    const item = app.content
      .control("room", s.garden.id)
      .fire("drop", foreign(JSON.stringify({ type: "Item", uuid: "Item.x" })));
    app.content.control("room", s.garden.id).fire("drop", foreign("{oops"));
    app.content.control("room", s.smithy.id).fire("drop", foreign(actor));
    await flush();

    // Assert
    expect(item.defaultPrevented).toBe(false);
    expect(s.deps.askGm).not.toHaveBeenCalled();
    expect(s.world.notices.map((n) => n.message)).toEqual([
      "immersive-bastions.roster.outcome.full",
    ]);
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

  it("turns a Menagerie creature's defending off and on with its shield", async () => {
    // Arrange
    const s = setup();
    const { wolf, key } = menagerieWithWolf(s);
    const app = await opened(s);

    // Act: off, then on again once the tab is drawn anew
    app.content.control("defend", key).fire("click");
    await flush();
    const off = wolf.getFlag(M, "defends");
    await app.render();
    app.content.control("defend", key).fire("click");
    await flush();

    // Assert
    expect(off).toBe(false);
    expect(wolf.getFlag(M, "defends")).toBeUndefined();
    expect(s.deps.confirm).not.toHaveBeenCalled();
  });

  it("warns when the shield is refused, and ignores a key naming no slot", async () => {
    // Arrange: drawn while the owner is home
    const base = setup();
    let away = false;
    const s = {
      ...base,
      deps: { ...base.deps, presence: () => (away ? AWAY : PRESENT) },
    };
    const { wolf, key } = menagerieWithWolf(s);
    const app = await opened(s);
    const button = app.content.control("defend", key);

    // Act: refused once the owner is away; then a broken key
    away = true;
    button.fire("click");
    await flush();
    button.dataset.ibDefend = "nowhere:defenders:0";
    button.fire("click");
    await flush();

    // Assert
    expect(s.world.notices).toEqual([
      { level: "warn", message: "immersive-bastions.roster.outcome.away" },
    ]);
    expect(wolf.getFlag(M, "defends")).toBeUndefined();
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

  it("asks once when Dismiss, Let go or Disband is pressed twice", async () => {
    // Arrange: a hireling, a creature lost in an attack, and an army
    const s = setup(false);
    const wolf = new FakeActor({
      name: "Wolf",
      type: "npc",
      flags: {
        [M]: { ownerUuid: s.character.uuid, role: "creature", status: "dead" },
      },
    });
    s.world.actors.push(wolf);
    s.world.documents.set(wolf.uuid, wolf);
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
    const buttons = [
      app.content.control("dismiss", `${s.smithy.id}:hirelings:0`),
      app.content.control("unplaced", "0"),
      app.content.control("disband", s.smithy.id),
    ];

    // Act
    for (const button of buttons) {
      button.fire("click");
      button.fire("click");
    }
    await flush();

    // Assert
    expect(s.deps.confirm).toHaveBeenCalledTimes(3);
  });

  it("asks the GM's client once when Hire or Hire for every free place is pressed twice", async () => {
    // Arrange: the Garden has two free places
    const s = setup();
    s.garden.system.hirelings = { value: [], max: 2 };
    const app = await opened({ ...s, deps: { ...s.deps, isGM: () => true } });
    const hire = app.content.control("hire", s.garden.id);
    const all = app.content.control("staff", s.garden.id);

    // Act
    hire.fire("click");
    hire.fire("click");
    await flush();
    all.fire("click");
    all.fire("click");
    await flush();
    await flush();

    // Assert: one for Hire, one per place for Hire for every free place
    expect(s.deps.askGm).toHaveBeenCalledTimes(3);
  });

  it("opens one dialog when Add an NPC is pressed twice", async () => {
    // Arrange
    const s = setup();
    const form = vi.fn(() => Promise.resolve(null));
    const npcs = () => [{ uuid: "Actor.zed", name: "Zed", staff: false }];
    const app = await opened({ ...s, deps: { ...s.deps, npcs, form } });
    const add = app.content.control("add", s.garden.id);

    // Act
    add.fire("click");
    add.fire("click");
    await flush();

    // Assert
    expect(form).toHaveBeenCalledTimes(1);
  });

  it("lets the GM record the army's losses", async () => {
    // Arrange
    const base = setup();
    const s = { ...base, deps: { ...base.deps, isGM: () => true } };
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
    const field = app.content.control("guards", s.smithy.id);

    // Act
    field.value = "7";
    field.fire("change");
    await flush();

    // Assert
    expect(s.smithy.getFlag(M, "army")).toMatchObject({ guards: 7 });
  });
});
