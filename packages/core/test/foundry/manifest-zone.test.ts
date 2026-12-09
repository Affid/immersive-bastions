import { describe, expect, it, vi } from "vitest";
import { MANIFEST_PLANES } from "../../src/domain/khorvaire-charms.ts";
import { MANIFEST_ZONE } from "../../src/domain/khorvaire-rooms.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { manifestDone } from "../../src/foundry/manifest-done.ts";
import { outcomeDone } from "../../src/foundry/outcome-done.ts";
import { outcomeHooks } from "../../src/foundry/outcome-wiring.ts";
import {
  installOrderHooks,
  type OrderActivity,
} from "../../src/foundry/orders.ts";
import {
  modeCard,
  saveMode,
  type ModeDeps,
} from "../../src/foundry/room-modes.ts";
import { modeHtml } from "../../src/foundry/room-modes-view.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeItem,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
type Listener = (...args: never[]) => unknown;

/** A character with a Manifest Zone, a bastion and a viewer of the card. */
async function setup(options: { gm?: boolean; owner?: boolean } = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: MANIFEST_ZONE,
    size: "vast",
  });
  facility.name = "Manifest Zone";
  const bastion = await ensureStorage(world, character);
  const confirm = vi.fn(() => Promise.resolve(true));
  const deps: ModeDeps = {
    port: world.port,
    isGM: () => options.gm ?? false,
    canManage: () => options.owner ?? true,
    gm: memoryGmState(),
    confirm,
    onError: vi.fn(),
  };
  const real = facility as unknown as FacilityItem;
  return { world, character, facility, real, bastion, deps, confirm };
}

/** A panel whose one select for the room shows this value. */
function panel(value: string) {
  const selects = [{ value, dataset: { ibModeSlot: "0" } }];
  return { querySelectorAll: () => selects } as unknown as ParentNode;
}

const app = () => ({ render: vi.fn() });

describe("the Manifest Zone's plane on its card", () => {
  it("offers the owner the 11 planes until one is picked", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

    // Assert
    expect(card).toEqual({
      kind: "plane",
      chosen: [],
      options: MANIFEST_PLANES,
      slots: 1,
      canChange: true,
      fixed: 0,
    });
  });

  it("keeps the owner's pick, which only a GM changes", async () => {
    // Arrange
    const owner = await setup();
    const gm = await setup({ gm: true });
    const other = await setup({ owner: false });
    for (const ctx of [owner, gm, other])
      await ctx.facility.setFlag(M, "plane", "fernia");

    // Act
    const cards = [owner, gm, other].map((ctx) =>
      modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps),
    );

    // Assert
    expect(cards[0]).toMatchObject({ chosen: ["fernia"], canChange: false });
    expect(cards[1]).toMatchObject({ chosen: ["fernia"], canChange: true });
    expect(cards[2]?.canChange).toBe(false);
  });

  it("shows no plane for one the module doesn't know", async () => {
    const ctx = await setup();
    await ctx.facility.setFlag(M, "plane", "kythri");

    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

    expect(card).toMatchObject({ chosen: [], canChange: true });
  });

  it("names the plane, with the hint once picked", () => {
    // Arrange
    const room = {
      id: "z1",
      name: "Manifest Zone",
      modes: {
        kind: "plane" as const,
        chosen: ["fernia"],
        options: MANIFEST_PLANES,
        slots: 1,
        canChange: false,
        fixed: 1,
      },
    };
    const l = (key: string, data?: Readonly<Record<string, string>>) =>
      data ? `${key}${JSON.stringify(data)}` : key;

    // Act
    const html = modeHtml(room, l);

    // Assert
    expect(html).toContain(
      `${M}.bastion.rooms.mode.plane{&quot;names&quot;:&quot;${M}.zone.plane.fernia&quot;}`,
    );
    expect(html).toContain(`${M}.bastion.rooms.mode.planeHint`);
    expect(html).not.toContain("<select");
  });
});

describe("saving the Manifest Zone's plane", () => {
  it("saves the owner's plane once confirmed, then keeps it", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    await saveMode(panel("irian"), ctx.character, ctx.facility.id, app(), {
      ...ctx.deps,
    });
    await saveMode(panel("mabar"), ctx.character, ctx.facility.id, app(), {
      ...ctx.deps,
    });

    // Assert
    expect(ctx.facility.getFlag(M, "plane")).toBe("irian");
    expect(ctx.confirm).toHaveBeenCalledTimes(1);
    expect(ctx.confirm).toHaveBeenCalledWith(
      `${M}.bastion.rooms.mode.planeTitle`,
      `${M}.bastion.rooms.mode.planeConfirm {"names":"${M}.zone.plane.irian"}`,
    );
  });

  it("saves nothing when the owner cancels, or for a plane it doesn't know", async () => {
    // Arrange
    const ctx = await setup();
    ctx.confirm.mockResolvedValueOnce(false);

    // Act
    await saveMode(panel("irian"), ctx.character, ctx.facility.id, app(), {
      ...ctx.deps,
    });
    await saveMode(panel("kythri"), ctx.character, ctx.facility.id, app(), {
      ...ctx.deps,
    });

    // Assert
    expect(ctx.facility.getFlag(M, "plane")).toBeUndefined();
    expect(ctx.confirm).toHaveBeenCalledTimes(1);
  });

  it("lets a GM change the plane at once", async () => {
    // Arrange
    const ctx = await setup({ gm: true });
    await ctx.facility.setFlag(M, "plane", "fernia");

    // Act
    await saveMode(panel("risia"), ctx.character, ctx.facility.id, app(), {
      ...ctx.deps,
    });

    // Assert
    expect(ctx.facility.getFlag(M, "plane")).toBe("risia");
    expect(ctx.confirm).not.toHaveBeenCalled();
  });

  it("keeps the plane when another pick lands after the owner's confirmation", async () => {
    // Arrange
    const ctx = await setup();
    ctx.confirm.mockImplementationOnce(async () => {
      await ctx.facility.setFlag(M, "plane", "syrania");
      return true;
    });

    // Act
    await saveMode(panel("irian"), ctx.character, ctx.facility.id, app(), {
      ...ctx.deps,
    });

    // Assert
    expect(ctx.facility.getFlag(M, "plane")).toBe("syrania");
  });
});

/** The order hooks of a player's client, and a use of the Zone's order. */
function orderHooks(world: ReturnType<typeof fakeWorld>, item: FakeItem) {
  const listeners = new Map<string, Listener>();
  installOrderHooks(
    {
      on: (hook: string, fn: Listener) => {
        listeners.set(hook, fn);
        return 1;
      },
    },
    {
      port: world.port,
      settings: () => DEFAULT_SETTINGS,
      messages: () => [],
      categoryOf: () => undefined,
      onError: vi.fn(),
      isGM: () => false,
      canManage: () => true,
      askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
      gmOnline: () => true,
    },
  );
  const pre = listeners.get("dnd5e.preUseActivity") as (
    a: OrderActivity,
  ) => unknown;
  return (order: string): unknown => pre({ type: "order", order, item });
}

describe("the Manifest Zone's Empower order", () => {
  it("is refused until a plane is picked", async () => {
    // Arrange
    const ctx = await setup();
    const use = orderHooks(ctx.world, ctx.facility);

    // Act
    const allowed = use("empower");

    // Assert
    expect(allowed).toBe(false);
    expect(ctx.world.notices).toEqual([
      {
        level: "warn",
        message: expect.stringContaining(
          `${M}.orders.veto.no-plane {"facility":"Manifest Zone"`,
        ) as string,
      },
    ]);
  });

  it("goes on once a plane is picked, and the Zone's other orders always", async () => {
    // Arrange
    const ctx = await setup();
    const use = orderHooks(ctx.world, ctx.facility);

    // Act
    const enlarge = use("enlarge");
    await ctx.facility.setFlag(M, "plane", "thelanis");
    const empower = use("empower");

    // Assert
    expect(enlarge).toBeUndefined();
    expect(empower).toBeUndefined();
    expect(ctx.world.notices).toEqual([]);
  });

  it("leaves other rooms' Empower alone", async () => {
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "theater");
    await ensureStorage(world, character);

    expect(orderHooks(world, facility)("empower")).toBeUndefined();
    expect(world.notices).toEqual([]);
  });
});

/** Outcome deps on the active GM's client, without the GM's settings. */
const baseDeps = (world: ReturnType<typeof fakeWorld>) => ({
  port: world.port,
  recipients: () => ["player1", "gm1"],
  gm: memoryGmState(),
  turnOf: () => 2,
  journals: { get: () => undefined, create: vi.fn() },
  drawImplement: () => Promise.resolve(undefined),
});

/** The same, with the GM's charm items. */
const outcomeDeps = (
  world: ReturnType<typeof fakeWorld>,
  items: Readonly<Record<string, string>> = {},
) => ({
  ...baseDeps(world),
  settings: {
    register: vi.fn(),
    get: (_ns: string, key: string) =>
      key === "charmItems" ? { items } : undefined,
  },
});

const charmsOf = (character: { items: { all: readonly FakeItem[] } }) =>
  character.items.all.filter((i) => i.type !== "facility");

const lastCard = (world: ReturnType<typeof fakeWorld>): string =>
  JSON.stringify(world.messages.at(-1));

describe("the end of the Manifest Zone's Empower", () => {
  it("gives the owner the plane's charm, wherever they are, with a card", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.setFlag(M, "plane", "fernia");
    await ctx.bastion.setFlag(M, "presence", { away: true });

    // Act
    await manifestDone(ctx.real, outcomeDeps(ctx.world));

    // Assert
    const charms = charmsOf(ctx.character);
    expect(charms).toHaveLength(1);
    expect(charms[0]?.name).toBe(`${M}.rests.charm.manifestFernia.name`);
    expect(charms[0]?.getFlag(M, "restItem")).toMatchObject({
      kind: "charm",
      key: "manifestFernia",
      facilityId: ctx.facility.id,
      expiresAt: null,
    });
    expect(ctx.world.messages).toHaveLength(1);
    expect(lastCard(ctx.world)).toContain(`${M}.zone.card.gained`);
    expect(lastCard(ctx.world)).toContain(
      `${M}.rests.charm.manifestFernia.name`,
    );
  });

  it("gives no second charm while the owner still has that one, and says so", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.setFlag(M, "plane", "mabar");
    await manifestDone(ctx.real, outcomeDeps(ctx.world));

    // Act
    await manifestDone(ctx.real, outcomeDeps(ctx.world));

    // Assert
    expect(charmsOf(ctx.character)).toHaveLength(1);
    expect(ctx.world.messages).toHaveLength(2);
    expect(lastCard(ctx.world)).toContain(`${M}.zone.card.held`);
  });

  it("gives the GM's item for that charm when one is picked", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.setFlag(M, "plane", "syrania");
    const picked = new FakeItem({
      _id: "pick1",
      name: "Wings of Syrania",
      type: "feat",
      system: { uses: { max: "1", spent: 0 } },
    });
    ctx.world.documents.set(picked.uuid, picked);

    // Act
    await manifestDone(
      ctx.real,
      outcomeDeps(ctx.world, { manifestSyrania: picked.uuid }),
    );

    // Assert
    expect(charmsOf(ctx.character)[0]?.name).toBe("Wings of Syrania");
    expect(lastCard(ctx.world)).toContain("Wings of Syrania");
  });

  it("gives the module's own charm without the GM's settings", async () => {
    const ctx = await setup();
    await ctx.facility.setFlag(M, "plane", "daanvi");
    await manifestDone(ctx.real, baseDeps(ctx.world));

    expect(charmsOf(ctx.character)[0]?.name).toBe(
      `${M}.rests.charm.manifestDaanvi.name`,
    );
  });

  it("gives nothing, with a card, when no plane the module knows is set", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.setFlag(M, "plane", "kythri");

    // Act
    await manifestDone(ctx.real, outcomeDeps(ctx.world));

    // Assert
    expect(charmsOf(ctx.character)).toHaveLength(0);
    expect(lastCard(ctx.world)).toContain(`${M}.zone.card.none`);
  });

  it("does nothing for a Zone no character owns", async () => {
    const ctx = await setup();
    const orphan = { ...ctx.real, parent: null } as unknown as FacilityItem;

    await manifestDone(orphan, outcomeDeps(ctx.world));

    expect(ctx.world.messages).toHaveLength(0);
  });

  it("is where outcomeDone sends the Zone's kind", async () => {
    const ctx = await setup();
    await ctx.facility.setFlag(M, "plane", "risia");

    await outcomeDone(ctx.real, "manifest", outcomeDeps(ctx.world));

    expect(charmsOf(ctx.character)[0]?.name).toBe(
      `${M}.rests.charm.manifestRisia.name`,
    );
  });
});

describe("the Manifest Zone after a move", () => {
  const settling = async (ctx: Awaited<ReturnType<typeof setup>>) => {
    await ctx.facility.setFlag(M, "unsettled", true);
    await ctx.bastion.setFlag(
      M,
      `orderRecords.${ctx.facility.id}.settling`,
      true,
    );
  };

  it("relinks at its next Empower's end: settled, a card, no charm", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.setFlag(M, "plane", "lamannia");
    await settling(ctx);

    // Act
    await manifestDone(ctx.real, outcomeDeps(ctx.world));

    // Assert
    expect(charmsOf(ctx.character)).toHaveLength(0);
    expect(ctx.facility.getFlag(M, "unsettled")).toBeUndefined();
    expect(ctx.world.messages).toHaveLength(1);
    expect(lastCard(ctx.world)).toContain(`${M}.travel.card.linked`);
    expect(lastCard(ctx.world)).toContain(`${M}.zone.plane.lamannia`);
  });

  it("gives its charm when the Empower was issued before the move", async () => {
    const ctx = await setup();
    await ctx.facility.setFlag(M, "plane", "irian");
    await ctx.facility.setFlag(M, "unsettled", true);

    await manifestDone(ctx.real, outcomeDeps(ctx.world));

    expect(charmsOf(ctx.character)).toHaveLength(1);
    expect(ctx.facility.getFlag(M, "unsettled")).toBe(true);
  });

  it("opens the plane to its owner again until the relinking Empower is issued", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.setFlag(M, "plane", "fernia");
    await ctx.facility.setFlag(M, "unsettled", true);

    // Act
    const open = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);
    await ctx.facility.update({
      system: { progress: { value: 0, max: 7, order: "empower" } },
    });
    const issued = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

    // Assert
    expect(open).toMatchObject({ canChange: true, fixed: 0 });
    expect(issued).toMatchObject({ canChange: false, fixed: 1 });
  });

  it("saves the owner's new plane while it relinks", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.setFlag(M, "plane", "fernia");
    await ctx.facility.setFlag(M, "unsettled", true);

    // Act
    await saveMode(panel("risia"), ctx.character, ctx.facility.id, app(), {
      ...ctx.deps,
    });

    // Assert
    expect(ctx.facility.getFlag(M, "plane")).toBe("risia");
  });
});

describe("outcomeHooks, the GM's charm items", () => {
  it("hands the settings to the GM's chunk", async () => {
    // Arrange
    const world = fakeWorld();
    const run = vi.fn(() => Promise.resolve());
    const settings = { register: vi.fn(), get: vi.fn() };
    const hooks = outcomeHooks({
      port: world.port,
      services: (() => Promise.resolve({ outcomeDone: run })) as never,
      gmState: memoryGmState(),
      recipients: () => [],
      settings,
    });
    const { facility } = characterWithFacility(world, "", {
      identifier: MANIFEST_ZONE,
    });

    // Act
    await hooks.onOutcome?.(facility as unknown as FacilityItem, "empower");

    // Assert
    expect(run).toHaveBeenCalledWith(
      facility,
      "manifest",
      expect.objectContaining({ settings }),
    );
  });
});
