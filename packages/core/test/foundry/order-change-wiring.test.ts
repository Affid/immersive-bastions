import { describe, expect, it, vi } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { orderChangeServices } from "../../src/foundry/order-change-services.ts";
import { orderChangeAction } from "../../src/foundry/order-change-wiring.ts";
import { orderKit } from "../../src/foundry/order-kit.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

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
      { character: ctx.character, bastion: ctx.bastion },
      raw,
      OWNER,
      expect.objectContaining({ kit: orderKit }),
    );
  });

  it("refuses someone who doesn't own the character, and a bad uuid", async () => {
    const ctx = await setup();
    const action = orderChangeAction(ctx.env);

    expect(
      action({ characterUuid: ctx.character.uuid }, { id: "p2", isGM: false }),
    ).toEqual({ ok: false, code: "forbidden" });
    expect(action({ characterUuid: "nope" }, OWNER)).toEqual({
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
      { character: ctx.character, bastion: ctx.bastion },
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
