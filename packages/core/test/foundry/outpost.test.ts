import { afterEach, describe, expect, it, vi } from "vitest";
import { DRAGONMARK_OUTPOST } from "../../src/domain/khorvaire-rooms.ts";
import { hasRestBenefit } from "../../src/domain/rest-rooms.ts";
import type { GmServices } from "../../src/foundry/gm-services.ts";
import {
  installOrderHooks,
  type OrderActivity,
  type OrderDeps,
} from "../../src/foundry/orders.ts";
import { favorVeto, installOutpostWatch } from "../../src/foundry/outpost.ts";
import { restNoteKey } from "../../src/foundry/rest-overview.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
type Listener = (...args: unknown[]) => unknown;

async function setup(house?: string, favorAt?: number, renown = 0) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: DRAGONMARK_OUTPOST,
  });
  facility.name = "Outpost";
  if (house) await facility.setFlag(M, "house", house);
  if (favorAt !== undefined) await facility.setFlag(M, "favorAt", favorAt);
  character.addItem({
    name: "Renown",
    type: "renown",
    system: { modifiers: [{ faction: "house-cannith", value: renown }] },
  });
  const real = facility as unknown as FacilityItem;
  return { world, character, facility, real };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("favorVeto", () => {
  it("refuses House Favor until the renown with the house is above the one it was used at", async () => {
    // Arrange
    const ctx = await setup("cannith", 12, 12);

    // Act
    const veto = favorVeto(ctx.real, "empower", ctx.world.port, () => true);

    // Assert
    expect(veto).toBe(false);
    expect(ctx.world.notices).toEqual([
      {
        level: "warn",
        message: `${M}.dragonmark.favorUsed ${JSON.stringify({
          renown: "12",
          house: `${M}.dragonmark.house.cannith`,
        })}`,
      },
    ]);
  });

  it("lets it through once the renown rose, or when it was never used", async () => {
    // Arrange
    const rose = await setup("cannith", 12, 13);
    const fresh = await setup("cannith", undefined, 0);

    // Act and assert
    expect(
      favorVeto(rose.real, "empower", rose.world.port, () => true),
    ).toBeUndefined();
    expect(
      favorVeto(fresh.real, "empower", fresh.world.port, () => true),
    ).toBeUndefined();
  });

  it("leaves it to the table with dnd5e's Renown off, or no house", async () => {
    // Arrange
    const off = await setup("cannith", 12, 0);
    const none = await setup(undefined, 12, 0);

    // Act and assert
    expect(
      favorVeto(off.real, "empower", off.world.port, () => false),
    ).toBeUndefined();
    expect(
      favorVeto(none.real, "empower", none.world.port, () => true),
    ).toBeUndefined();
  });

  it("reads dnd5e's Renown setting when not told", async () => {
    // Arrange
    const ctx = await setup("cannith", 12, 0);
    vi.stubGlobal("game", { settings: { get: () => true } });

    // Act and assert
    expect(favorVeto(ctx.real, "empower", ctx.world.port)).toBe(false);
  });

  it("is about the Outpost's Empower alone", async () => {
    // Arrange
    const ctx = await setup("cannith", 12, 0);
    const smithy = characterWithFacility(ctx.world, "smithy").facility;

    // Act and assert
    expect(
      favorVeto(ctx.real, "enlarge", ctx.world.port, () => true),
    ).toBeUndefined();
    expect(
      favorVeto(
        smithy as unknown as FacilityItem,
        "empower",
        ctx.world.port,
        () => true,
      ),
    ).toBeUndefined();
  });

  it("is checked when dnd5e uses the order", async () => {
    // Arrange
    const ctx = await setup("cannith", 12, 0);
    vi.stubGlobal("game", { settings: { get: () => true } });
    const listeners = new Map<string, Listener>();
    const deps = {
      port: ctx.world.port,
      settings: () => DEFAULT_SETTINGS,
      messages: () => [],
      categoryOf: () => undefined,
      onError: vi.fn(),
      isGM: () => false,
      canManage: () => true,
      askGm: vi.fn(),
      gmOnline: () => true,
    } as unknown as OrderDeps;
    installOrderHooks(
      {
        on: (hook: string, fn: Listener) => {
          listeners.set(hook, fn);
          return 1;
        },
      } as never,
      deps,
    );
    const activity: OrderActivity = {
      type: "order",
      order: "empower",
      item: ctx.facility,
    };

    // Act
    const result = listeners.get("dnd5e.preUseActivity")?.(activity);

    // Assert
    expect(result).toBe(false);
  });
});

describe("the Outpost on rests", () => {
  it("gives something on a rest at the bastion, said on its card", () => {
    expect(hasRestBenefit([DRAGONMARK_OUTPOST])).toBe(true);
    expect(restNoteKey(DRAGONMARK_OUTPOST)).toBe(
      `${M}.rests.room.dragonmark-outpost`,
    );
  });
});

function watch(gm = true) {
  const world = fakeWorld();
  world.gm = gm;
  const { character, facility } = characterWithFacility(world, "", {
    identifier: DRAGONMARK_OUTPOST,
  });
  const listeners: Listener[] = [];
  const outpostHouse = vi.fn(() => Promise.resolve());
  const services = vi.fn(() =>
    Promise.resolve({ outpostHouse } as unknown as GmServices),
  );
  const serial = vi.fn((_key: string, task: () => Promise<unknown>) => task());
  const onError = vi.fn();
  installOutpostWatch({
    hooks: {
      on: (hook: string, fn: Listener) => {
        if (hook === "updateItem") listeners.push(fn);
        return 1;
      },
    } as never,
    port: world.port,
    services,
    serial: serial as never,
    recipients: () => ["gm1"],
    onError,
  });
  const update = (item: unknown, changes: unknown) => {
    for (const fn of listeners) fn(item, changes);
  };
  return { world, character, facility, outpostHouse, serial, onError, update };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("installOutpostWatch", () => {
  it("has the active GM's client give renown, in the character's queue, once a house is saved", async () => {
    // Arrange
    const ctx = watch();

    // Act
    ctx.update(ctx.facility, { flags: { [M]: { house: "cannith" } } });
    await flush();

    // Assert
    expect(ctx.serial).toHaveBeenCalledWith(
      ctx.character.uuid,
      expect.any(Function),
    );
    expect(ctx.outpostHouse).toHaveBeenCalledWith(
      ctx.facility,
      expect.objectContaining({ port: ctx.world.port }),
    );
  });

  it("does nothing on other clients, other changes or other items", async () => {
    // Arrange
    const player = watch(false);
    const ctx = watch();
    const feat = ctx.character.addItem({ name: "Feat", type: "feat" });

    // Act
    player.update(player.facility, { flags: { [M]: { house: "cannith" } } });
    ctx.update(ctx.facility, { flags: { [M]: { favorAt: 3 } } });
    ctx.update(ctx.facility, { system: { size: "vast" } });
    ctx.update(feat, { flags: { [M]: { house: "cannith" } } });
    await flush();

    // Assert
    expect(player.outpostHouse).not.toHaveBeenCalled();
    expect(ctx.outpostHouse).not.toHaveBeenCalled();
  });

  it("reports a failure", async () => {
    // Arrange
    const ctx = watch();
    ctx.outpostHouse.mockRejectedValueOnce(new Error("boom"));

    // Act
    ctx.update(ctx.facility, { flags: { [M]: { house: "orien" } } });
    await flush();

    // Assert
    expect(ctx.onError).toHaveBeenCalled();
  });
});

describe("a facility without a character", () => {
  it("is never watched", async () => {
    // Arrange
    const ctx = watch();
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "", {
      identifier: DRAGONMARK_OUTPOST,
    });
    await ensureStorage(world, facility.parent as never);
    facility.parent = null;

    // Act
    ctx.update(facility, { flags: { [M]: { house: "orien" } } });
    await flush();

    // Assert
    expect(ctx.outpostHouse).not.toHaveBeenCalled();
  });
});
