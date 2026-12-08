import { describe, expect, it, vi } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { orderChangeServices } from "../../src/foundry/order-change-services.ts";
import {
  orderChangeAction,
  orderKit,
} from "../../src/foundry/order-change-wiring.ts";
import { recordOf } from "../../src/foundry/order-records.ts";
import { recordFor } from "../../src/domain/order-record.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const OWNER = { id: "player1", isGM: false };

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  const changeOrder = vi.fn(() =>
    Promise.resolve({ ok: true as const, value: { gold: 0 } }),
  );
  const env = {
    port: world.port,
    userOwns: (userId: string) => userId === "player1",
    services: (() => Promise.resolve({ changeOrder })) as never,
    settings: () => DEFAULT_SETTINGS,
    gm: memoryGmState(),
    messages: () => [],
    serial: createSerializer(),
    rollEvent: () => Promise.resolve(),
    onError: vi.fn(),
  };
  return { world, character, facility, bastion, env, changeOrder };
}

describe("orderChangeAction", () => {
  it("queues an owner's change under the character, for the GM's chunk", async () => {
    // Arrange
    const ctx = await setup();
    const raw = { characterUuid: ctx.character.uuid, how: "cancel" };

    // Act
    const prepared = orderChangeAction(ctx.env)(raw, OWNER);

    // Assert
    expect(prepared).toMatchObject({ key: ctx.character.uuid });
    const answer = "run" in prepared ? await prepared.run() : prepared;
    expect(answer).toEqual({ ok: true, value: { gold: 0 } });
    expect(ctx.changeOrder).toHaveBeenCalledWith(
      raw,
      OWNER,
      expect.objectContaining({ kit: orderKit }),
    );
  });

  it("leaves checking the caller to the GM's chunk", async () => {
    // Arrange
    const ctx = await setup();
    const env = {
      ...ctx.env,
      services: () =>
        import("../../src/foundry/gm-services.ts").then((m) => m.gmServices),
    };

    // Act
    const stranger = orderChangeAction(env)(
      { characterUuid: ctx.character.uuid, how: "lock" },
      { id: "p2", isGM: false },
    );
    const bad = orderChangeAction(env)({ characterUuid: 7 }, OWNER);

    // Assert
    expect("run" in stranger ? await stranger.run() : stranger).toEqual({
      ok: false,
      code: "forbidden",
    });
    expect("run" in bad ? await bad.run() : bad).toEqual({
      ok: false,
      code: "malformed",
    });
  });
});

describe("orderChangeServices", () => {
  it("loads the chunk on first use and runs the change there", async () => {
    // Arrange
    const ctx = await setup();

    // Act: a cancel of an idle room finds nothing to cancel
    const answer = await orderChangeServices.changeOrder(
      {
        characterUuid: ctx.character.uuid,
        how: "cancel",
        facilityId: ctx.facility.id,
      },
      OWNER,
      { ...ctx.env, kit: orderKit },
    );

    // Assert
    expect(answer).toEqual({ ok: false, code: "missing" });
  });
});

describe("orderChangeServices.lockBefore", () => {
  it("locks the bastion's open orders at the world's time, in the GM's chunk", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.bastion.setFlag(M, `orderRecords.${ctx.facility.id}`, {
      ...recordFor(
        {
          order: "craft",
          days: 10,
          craftItem: null,
          quantity: 1,
          buildingSize: null,
          size: "roomy",
          special: true,
          trade: null,
        },
        { entryId: null, costGp: 0, recruit: null, issuedAt: 1, by: "u1" },
      ),
    });
    ctx.world.time = 4200;

    // Act
    await orderChangeServices.lockBefore(ctx.character, ctx.world.port);

    // Assert
    expect(recordOf(ctx.bastion, ctx.facility.id)?.lockedAt).toBe(4200);
  });

  it("does nothing for a character without a bastion", async () => {
    const ctx = await setup();
    ctx.world.actors.splice(ctx.world.actors.indexOf(ctx.bastion), 1);

    await expect(
      orderChangeServices.lockBefore(ctx.character, ctx.world.port),
    ).resolves.toBeUndefined();
  });
});
