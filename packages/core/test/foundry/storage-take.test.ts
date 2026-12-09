import { describe, expect, it, vi } from "vitest";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { refused, type GmAnswer } from "../../src/foundry/gm-request.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  installTake,
  TAKE_ACTION,
  takeAction,
  type TakeClientDeps,
  type TakeDeps,
} from "../../src/foundry/storage-take.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER: Caller = { id: "player1", isGM: false };
const STRANGER: Caller = { id: "player2", isGM: false };
type Listener = (...args: unknown[]) => unknown;

async function setup() {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  const sword = bastion.addItem({ name: "Sword", type: "weapon" });
  world.documents.set(sword.uuid, sword);
  const bag = character.addItem({ name: "Bag", type: "container" });
  const deps: TakeDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    userOwns: (userId, actor) => actor.ownership[userId] === 3,
  };
  return { world, character, bastion, sword, bag, deps };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

function take(
  ctx: Ctx,
  caller: Caller = PLAYER,
  extra: object = {},
): Promise<GmAnswer> {
  const raw = {
    itemUuid: ctx.sword.uuid,
    targetUuid: ctx.character.uuid,
    containerId: null,
    ...extra,
  };
  const prepared = takeAction(ctx.deps)(raw, caller);
  return "run" in prepared ? prepared.run() : Promise.resolve(prepared);
}

describe("takeAction", () => {
  it("queues under the bastion's character", async () => {
    const ctx = await setup();
    const raw = {
      itemUuid: ctx.sword.uuid,
      targetUuid: ctx.character.uuid,
      containerId: null,
    };
    const prepared = takeAction(ctx.deps)(raw, PLAYER);
    expect("key" in prepared && prepared.key).toBe(ctx.character.uuid);
  });

  it("moves the item from storage onto the owner's character", async () => {
    const ctx = await setup();
    expect(await take(ctx)).toEqual({ ok: true, value: "taken" });
    expect(ctx.bastion.items.find((i) => i.name === "Sword")).toBeUndefined();
    expect(ctx.character.items.find((i) => i.name === "Sword")).toBeDefined();
  });

  it("puts it into the character's container when dropped there", async () => {
    const ctx = await setup();
    await take(ctx, PLAYER, { containerId: ctx.bag.id });
    const moved = ctx.character.items.find((i) => i.name === "Sword");
    expect((moved?.system as { container?: unknown }).container).toBe(
      ctx.bag.id,
    );
  });

  it("keeps goods at the bastion while the owner is away", async () => {
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "presence", {
      away: true,
      canCommunicate: true,
    });
    expect(await take(ctx)).toEqual({ ok: true, value: "away" });
    expect(ctx.bastion.items.find((i) => i.name === "Sword")).toBeDefined();
  });

  describe("while the owner is away", () => {
    /** A room's storage, as the bastion actor keeps it, holding `item`. */
    function roomStore(ctx: Ctx, facility: { uuid: string; name: string }) {
      return ctx.bastion.addItem({
        name: facility.name,
        type: "container",
        flags: { [M]: { facilityUuid: facility.uuid } },
      });
    }

    function storeIn(ctx: Ctx, containerId: string, name = "Silk") {
      const item = ctx.bastion.addItem({
        name,
        type: "loot",
        system: { container: containerId },
      });
      ctx.world.documents.set(item.uuid, item);
      return item;
    }

    async function away(ctx: Ctx): Promise<void> {
      await ctx.bastion.setFlag(M, "presence", {
        away: true,
        canCommunicate: true,
      });
    }

    function addVault(ctx: Ctx, system: object = {}) {
      return ctx.character.addItem({
        name: "Kundarak Vault",
        type: "facility",
        system: {
          identifier: "kundarak-vault",
          type: { value: "special", subtype: "" },
          ...system,
        },
      });
    }

    it("lets the owner take a Kundarak Vault's goods, from any Kundarak bank", async () => {
      // Arrange
      const ctx = await setup();
      const store = roomStore(ctx, addVault(ctx));
      const silk = storeIn(ctx, store.id);
      await away(ctx);

      // Act
      const answer = await take(ctx, PLAYER, { itemUuid: silk.uuid });

      // Assert
      expect(answer).toEqual({ ok: true, value: "taken" });
      expect(ctx.character.items.find((i) => i.name === "Silk")).toBeDefined();
    });

    it("lets them take from a container inside the Vault's storage too", async () => {
      // Arrange
      const ctx = await setup();
      const store = roomStore(ctx, addVault(ctx));
      const pouch = storeIn(ctx, store.id, "Pouch");
      const gem = storeIn(ctx, pouch.id, "Gem");
      await away(ctx);

      // Act
      const answer = await take(ctx, PLAYER, { itemUuid: gem.uuid });

      // Assert
      expect(answer).toEqual({ ok: true, value: "taken" });
    });

    it("keeps a shut Vault's goods at the bastion", async () => {
      // Arrange: a Vault an event shut down gives none of its benefits
      const ctx = await setup();
      const store = roomStore(ctx, addVault(ctx, { disabled: true }));
      const silk = storeIn(ctx, store.id);
      await away(ctx);

      // Act
      const answer = await take(ctx, PLAYER, { itemUuid: silk.uuid });

      // Assert
      expect(answer).toEqual({ ok: true, value: "away" });
      expect(
        ctx.character.items.find((i) => i.name === "Silk"),
      ).toBeUndefined();
    });

    it("keeps other rooms' goods at the bastion", async () => {
      // Arrange: the Smithy's storage, and a DMG room with the Vault's identifier
      const ctx = await setup();
      const smithy = ctx.character.items.find((i) => i.type === "facility");
      if (!smithy) throw new Error("no Smithy");
      const iron = storeIn(ctx, roomStore(ctx, smithy).id, "Iron");
      const relabelled = addVault(ctx, {
        type: { value: "special", subtype: "storehouse" },
      });
      const salt = storeIn(ctx, roomStore(ctx, relabelled).id, "Salt");
      await away(ctx);

      // Act
      const answers = [
        await take(ctx, PLAYER, { itemUuid: iron.uuid }),
        await take(ctx, PLAYER, { itemUuid: salt.uuid }),
      ];

      // Assert
      expect(answers).toEqual([
        { ok: true, value: "away" },
        { ok: true, value: "away" },
      ]);
    });

    it("keeps goods whose storage names another character's Vault", async () => {
      // Arrange
      const ctx = await setup();
      const other = characterWithFacility(ctx.world, "", {
        identifier: "kundarak-vault",
      });
      const silk = storeIn(ctx, roomStore(ctx, other.facility).id);
      await away(ctx);

      // Act
      const answer = await take(ctx, PLAYER, { itemUuid: silk.uuid });

      // Assert
      expect(answer).toEqual({ ok: true, value: "away" });
    });

    it("keeps an item whose containers never reach a room", async () => {
      // Arrange: a box that says it lies inside itself
      const ctx = await setup();
      addVault(ctx);
      const box = ctx.bastion.addItem({ name: "Box", type: "container" });
      (box.system as { container?: string }).container = box.id;
      const ring = storeIn(ctx, box.id, "Ring");
      await away(ctx);

      // Act
      const answer = await take(ctx, PLAYER, { itemUuid: ring.uuid });

      // Assert
      expect(answer).toEqual({ ok: true, value: "away" });
    });

    it("still refuses a stranger the Vault's goods", async () => {
      const ctx = await setup();
      const silk = storeIn(ctx, roomStore(ctx, addVault(ctx)).id);
      await away(ctx);

      expect(await take(ctx, STRANGER, { itemUuid: silk.uuid })).toEqual(
        refused("forbidden"),
      );
    });
  });

  it("leaves containers in storage", async () => {
    const ctx = await setup();
    const chest = ctx.bastion.addItem({ name: "Chest", type: "container" });
    ctx.world.documents.set(chest.uuid, chest);
    expect(await take(ctx, PLAYER, { itemUuid: chest.uuid })).toEqual({
      ok: true,
      value: "container",
    });
  });

  it("refuses a stranger, and a target the caller doesn't own", async () => {
    const ctx = await setup();
    expect(await take(ctx, STRANGER)).toEqual(refused("forbidden"));
    const other = new FakeActor({ name: "Other", type: "character" });
    ctx.world.actors.push(other);
    ctx.world.documents.set(other.uuid, other);
    expect(await take(ctx, PLAYER, { targetUuid: other.uuid })).toEqual(
      refused("forbidden"),
    );
  });

  it("refuses an item that isn't in a bastion's storage", async () => {
    const ctx = await setup();
    const own = ctx.character.addItem({ name: "Mine", type: "weapon" });
    ctx.world.documents.set(own.uuid, own);
    expect(await take(ctx, PLAYER, { itemUuid: own.uuid })).toEqual(
      refused("missing"),
    );
  });

  it("refuses a container that isn't one", async () => {
    const ctx = await setup();
    expect(await take(ctx, PLAYER, { containerId: "nothere" })).toEqual(
      refused("missing"),
    );
  });

  it.each([
    ["a bad item", { itemUuid: "Item.x" }],
    ["a bad target", { targetUuid: "Scene.x" }],
    ["a bad container", { containerId: 5 }],
  ])("refuses %s as malformed", async (_label, extra) => {
    const ctx = await setup();
    expect(await take(ctx, PLAYER, extra)).toEqual(refused("malformed"));
  });

  it("takes an item once when two requests for it come in together", async () => {
    // Arrange: both read before the queue runs either
    const ctx = await setup();
    const raw = {
      itemUuid: ctx.sword.uuid,
      targetUuid: ctx.character.uuid,
      containerId: null,
    };
    const [first, second] = [1, 2].map(() => takeAction(ctx.deps)(raw, PLAYER));
    if (!first || !second || !("run" in first) || !("run" in second))
      throw new Error("not prepared");

    // Act
    const answers = [await first.run(), await second.run()];

    // Assert
    expect(answers).toEqual([{ ok: true, value: "taken" }, refused("missing")]);
    const swords = ctx.character.items.filter((i) => i.name === "Sword");
    expect(swords).toHaveLength(1);
  });

  it("removes the new copy when storage can't let go of the item", async () => {
    const ctx = await setup();
    ctx.sword.delete = () => Promise.reject(new Error("no"));
    await expect(take(ctx)).rejects.toThrow("no");
    expect(ctx.character.items.find((i) => i.name === "Sword")).toBeUndefined();
  });
});

describe("installTake", () => {
  function listen(ctx: Ctx, changes: Partial<TakeClientDeps> = {}) {
    const listeners = new Map<string, Listener>();
    const deps: TakeClientDeps = {
      port: ctx.world.port,
      isGM: () => false,
      askGm: vi.fn(() =>
        Promise.resolve({ ok: true as const, value: "taken" }),
      ),
      tell: vi.fn(() => true),
      onError: vi.fn(),
      ...changes,
    };
    installTake(
      { on: (hook, fn) => (listeners.set(hook, fn as Listener), 1) },
      deps,
    );
    const call = (hook: string, ...args: unknown[]): unknown =>
      listeners.get(hook)?.(...args);
    return { deps, call };
  }

  const dropOf = (uuid: string) => ({ type: "Item", uuid });

  it("stops a player's drop from storage and asks the GM's client", async () => {
    const ctx = await setup();
    const { deps, call } = listen(ctx);
    const result = call(
      "dropActorSheetData",
      ctx.character,
      {},
      dropOf(ctx.sword.uuid),
    );
    expect(result).toBe(false);
    await Promise.resolve();
    expect(deps.askGm).toHaveBeenCalledWith(TAKE_ACTION, {
      itemUuid: ctx.sword.uuid,
      targetUuid: ctx.character.uuid,
      containerId: null,
    });
  });

  it("asks for a drop onto one of the character's containers", async () => {
    const ctx = await setup();
    const { deps, call } = listen(ctx);
    expect(
      call("dnd5e.dropItemSheetData", ctx.bag, {}, dropOf(ctx.sword.uuid)),
    ).toBe(false);
    expect(deps.askGm).toHaveBeenCalledWith(
      TAKE_ACTION,
      expect.objectContaining({ containerId: ctx.bag.id }),
    );
  });

  it("leaves the GM's drops, and drops from elsewhere, to dnd5e", async () => {
    const ctx = await setup();
    const gm = listen(ctx, { isGM: () => true });
    expect(
      gm.call("dropActorSheetData", ctx.character, {}, dropOf(ctx.sword.uuid)),
    ).toBeUndefined();
    const player = listen(ctx);
    const own = ctx.character.addItem({ name: "Mine", type: "weapon" });
    ctx.world.documents.set(own.uuid, own);
    expect(
      player.call("dropActorSheetData", ctx.bastion, {}, dropOf(own.uuid)),
    ).toBeUndefined();
    expect(
      player.call(
        "dropActorSheetData",
        ctx.bastion,
        {},
        dropOf(ctx.sword.uuid),
      ),
    ).toBeUndefined();
    expect(
      player.call("dropActorSheetData", ctx.character, {}, { type: "Actor" }),
    ).toBeUndefined();
    expect(player.deps.askGm).not.toHaveBeenCalled();
  });

  it("ignores items of a staff actor that names the character", async () => {
    const ctx = await setup();
    const hireling = new FakeActor({
      name: "Hireling",
      type: "npc",
      flags: { [M]: { ownerUuid: ctx.character.uuid, role: "hireling" } },
    });
    const knife = hireling.addItem({ name: "Knife", type: "weapon" });
    ctx.world.documents.set(knife.uuid, knife);
    const { deps, call } = listen(ctx);
    expect(
      call("dropActorSheetData", ctx.character, {}, dropOf(knife.uuid)),
    ).toBeUndefined();
    expect(deps.askGm).not.toHaveBeenCalled();
  });
});
