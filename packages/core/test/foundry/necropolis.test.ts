import { describe, expect, it, vi } from "vitest";
import { NECROPOLIS } from "../../src/domain/faerun-rooms.ts";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import { onFacilityDeleted } from "../../src/foundry/lifecycle.ts";
import {
  installOrderHooks,
  type OrderActivity,
  type OrderDeps,
} from "../../src/foundry/orders.ts";
import { recruitDone } from "../../src/foundry/recruits.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { recruitDefenders } from "../../src/foundry/staff.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  returnsBeforeAdvance,
  type VisitWatchDeps,
} from "../../src/foundry/visit-watch.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const ROOM = "necropolis000001";

/** A character with a Red Wizard Necropolis made by hand, and its bastion. */
async function setup(
  defenders: readonly string[] = [],
  max: number | null = 8,
) {
  const world = fakeWorld();
  const { character, facility: barrack } = characterWithFacility(
    world,
    "barrack",
    { defenders: { value: [], max: 12 } },
  );
  const necropolis = character.addItem({
    _id: ROOM,
    name: "Necropolis",
    type: "facility",
    system: {
      type: { value: "special", subtype: "" },
      identifier: NECROPOLIS,
      progress: { value: 0, max: null, order: "", paid: false },
      defenders: { value: [...defenders], max },
      disabled: false,
    },
  });
  const bastion = await ensureStorage(world, character);
  return { world, character, barrack, necropolis, bastion };
}

const slots = (item: { system: Record<string, unknown> }): string[] =>
  (item.system.defenders as { value: string[] }).value;

const asFacility = (item: unknown): FacilityItem => item as FacilityItem;

describe("a Red Wizard Necropolis's recruit", () => {
  it("brings four undead defenders, entries of their own shared actor", async () => {
    // Arrange
    const s = await setup();

    // Act
    const count = await recruitDefenders(
      s.character,
      asFacility(s.necropolis),
      s.world.port,
    );

    // Assert
    expect(count).toBe(4);
    const undead = s.world.actors.find((a) => a.type === "npc");
    expect(undead?.name).toBe(`${M}.staff.undeadName {"name":"Hero"}`);
    expect(undead?.getFlag(M, "role")).toBe("defender");
    expect(undead?.getFlag(M, "ownerUuid")).toBe(s.character.uuid);
    expect(s.bastion.getFlag(M, "undeadActor")).toBe(undead?.id);
    expect(slots(s.necropolis)).toEqual(Array(4).fill(undead?.uuid));
  });

  it("keeps the undead apart from the Barrack's defenders, and within eight", async () => {
    // Arrange
    const s = await setup();
    const port = s.world.port;

    // Act
    await recruitDefenders(s.character, asFacility(s.necropolis), port);
    await recruitDefenders(s.character, asFacility(s.barrack), port);
    await recruitDefenders(s.character, asFacility(s.necropolis), port);
    const third = await recruitDefenders(
      s.character,
      asFacility(s.necropolis),
      port,
    );

    // Assert
    const [undead, defender] = s.world.actors.filter((a) => a.type === "npc");
    expect(s.world.actors.filter((a) => a.type === "npc")).toHaveLength(2);
    expect(third).toBe(0);
    expect(slots(s.necropolis)).toEqual(Array(8).fill(undead?.uuid));
    expect(slots(s.barrack)).toEqual(Array(4).fill(defender?.uuid));
    expect(s.bastion.getFlag(M, "defenderActor")).toBe(defender?.id);
  });

  it("counts the book's eight places for a room made without them, and writes them", async () => {
    // Arrange
    const s = await setup([], null);
    const port = s.world.port;
    const necropolis = asFacility(s.necropolis);

    // Act
    const first = await recruitDefenders(s.character, necropolis, port);
    const second = await recruitDefenders(s.character, necropolis, port);
    const third = await recruitDefenders(s.character, necropolis, port);

    // Assert
    expect([first, second, third]).toEqual([4, 4, 0]);
    expect(slots(s.necropolis)).toHaveLength(8);
    expect((s.necropolis.system.defenders as { max: number | null }).max).toBe(
      8,
    );
  });

  it("keeps the item's own number of places", async () => {
    // Arrange
    const s = await setup([], 6);
    const port = s.world.port;
    const necropolis = asFacility(s.necropolis);

    // Act
    const first = await recruitDefenders(s.character, necropolis, port);
    const second = await recruitDefenders(s.character, necropolis, port);

    // Assert
    expect([first, second]).toEqual([4, 2]);
    expect((s.necropolis.system.defenders as { max: number | null }).max).toBe(
      6,
    );
  });

  it("comes with auto-staffing, as the Barrack's", async () => {
    // Arrange
    const on = await setup();
    const off = await setup();
    const deps = (world: FakeWorld, autoStaff: boolean) => ({
      port: world.port,
      autoStaff: () => autoStaff,
      services: vi.fn<LoadServices>(() => Promise.resolve(gmServices)),
      recipients: () => ["gm1"],
      turnOf: () => 0,
    });

    // Act
    await recruitDone(asFacility(on.necropolis), deps(on.world, true));
    await recruitDone(asFacility(off.necropolis), deps(off.world, false));

    // Assert
    expect(slots(on.necropolis)).toHaveLength(4);
    expect(slots(off.necropolis)).toEqual([]);
  });
});

type Listener = (...args: never[]) => unknown;

/** The order hooks of a client; `use` issues one of the Necropolis's orders. */
function hooksOn(world: FakeWorld, necropolis: { id: string }) {
  const listeners = new Map<string, Listener>();
  const deps: OrderDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    messages: () => [],
    categoryOf: () => undefined,
    onError: vi.fn(),
    isGM: () => true,
    canManage: () => true,
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    gmOnline: () => true,
  };
  installOrderHooks(
    {
      on: (hook: string, fn: Listener) => {
        listeners.set(hook, fn);
        return 1;
      },
    },
    deps,
  );
  return (order: string): unknown => {
    const activity = { type: "order", order, item: necropolis };
    const pre = listeners.get("dnd5e.preUseActivity") as (
      a: OrderActivity,
    ) => unknown;
    return pre(activity as unknown as OrderActivity);
  };
}

describe("a full Necropolis", () => {
  it("refuses its recruit order, saying how full it is", async () => {
    // Arrange
    const s = await setup(Array(8).fill("Actor.u"));
    const use = hooksOn(s.world, s.necropolis);

    // Act
    const allowed = use("recruit");

    // Assert
    expect(allowed).toBe(false);
    expect(s.world.notices).toEqual([
      {
        level: "warn",
        message: `${M}.orders.veto.necropolis-full {"facility":"Necropolis","count":"8","max":"8"}`,
      },
    ]);
  });

  it("counts the book's eight places for a room made without them", async () => {
    // Arrange
    const empty = await setup([], null);
    const full = await setup(Array(8).fill("Actor.u"), null);

    // Act
    const allowed = hooksOn(empty.world, empty.necropolis)("recruit");
    const refused = hooksOn(full.world, full.necropolis)("recruit");

    // Assert
    expect(allowed).toBeUndefined();
    expect(refused).toBe(false);
    expect(full.world.notices).toEqual([
      {
        level: "warn",
        message: `${M}.orders.veto.necropolis-full {"facility":"Necropolis","count":"8","max":"8"}`,
      },
    ]);
  });

  it("takes the recruit while a place is free, and other orders when full", async () => {
    // Arrange
    const roomy = await setup(Array(7).fill("Actor.u"));
    const full = await setup(Array(8).fill("Actor.u"));

    // Act and assert
    expect(hooksOn(roomy.world, roomy.necropolis)("recruit")).toBeUndefined();
    expect(hooksOn(full.world, full.necropolis)("empower")).toBeUndefined();
    expect([...roomy.world.notices, ...full.world.notices]).toEqual([]);
  });
});

describe("removing the Necropolis", () => {
  it("drops its undead coming back, and no other room's", async () => {
    // Arrange
    const s = await setup();
    await s.bastion.setFlag(M, "undeadReturns", {
      [ROOM]: [14, 7],
      otherRoom0000001: [3],
    });

    // Act
    await onFacilityDeleted(
      s.character,
      asFacility(s.necropolis),
      s.world.port,
    );

    // Assert
    expect(s.bastion.getFlag(M, "undeadReturns")).toEqual({
      otherRoom0000001: [3],
    });
  });
});

describe("returnsBeforeAdvance", () => {
  function watchDeps(world: FakeWorld): VisitWatchDeps {
    return {
      port: world.port,
      services: vi.fn<LoadServices>(() => Promise.resolve(gmServices)),
      recipients: () => ["gm1"],
      isGM: () => true,
      onError: vi.fn(),
    };
  }

  it("takes an advance's days off the undead coming back", async () => {
    // Arrange
    const s = await setup();
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [14] });
    const deps = watchDeps(s.world);

    // Act
    await returnsBeforeAdvance(deps, createSerializer())(s.character, 7);

    // Assert
    expect(deps.services).toHaveBeenCalledTimes(1);
    expect(s.bastion.getFlag(M, "undeadReturns")).toEqual({ [ROOM]: [7] });
  });

  it("loads nothing for a bastion with none coming back, or no bastion", async () => {
    // Arrange
    const s = await setup();
    await s.bastion.setFlag(M, "undeadReturns", {});
    const { character: newcomer } = characterWithFacility(s.world);
    const deps = watchDeps(s.world);
    const before = returnsBeforeAdvance(deps, createSerializer());

    // Act
    await before(s.character, 7);
    await before(newcomer, 7);

    // Assert
    expect(deps.services).not.toHaveBeenCalled();
  });
});
