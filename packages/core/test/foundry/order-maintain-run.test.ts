import { describe, expect, it, vi } from "vitest";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { refused } from "../../src/foundry/gm-request.ts";
import type { OrderChangeDeps } from "../../src/foundry/order-cancel-run.ts";
import { changeOrder } from "../../src/foundry/order-change-chunk.ts";
import { orderKit } from "../../src/foundry/order-change-wiring.ts";
import { dropRite } from "../../src/foundry/rite-grant.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const OWNER: Caller = { id: "player1", isGM: false };
const GM: Caller = { id: "gm1", isGM: true };

/** A bastion whose turn is Maintain, its event rolled or not. */
async function setup(
  eventRolled = false,
  settings: Partial<ModuleSettings> = {},
) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, "turnRecord", {
    mode: "maintain",
    eventRolled,
    idleTurns: 0,
  });
  const deps: OrderChangeDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...settings }),
    gm: memoryGmState(),
    messages: () => [],
    kit: orderKit,
    dropRite,
    serial: createSerializer(),
    rollEvent: vi.fn(() => Promise.resolve()),
    onError: vi.fn(),
    userOwns: (userId) => userId === OWNER.id,
  };
  const ask = (how: string, caller = OWNER) =>
    changeOrder({ characterUuid: character.uuid, how }, caller, deps);
  return { bastion, deps, ask };
}

describe("Give orders instead", () => {
  it("takes an open Maintain back, so orders can be given", async () => {
    // Arrange
    const { bastion, ask } = await setup();

    // Act
    const answer = await ask("back");

    // Assert
    expect(answer).toEqual({ ok: true, value: "taken-back" });
    expect(bastion.getFlag(M, "turnRecord")).toMatchObject({
      mode: "undecided",
    });
  });

  it("can't take Maintain back once its event is rolled", async () => {
    const { bastion, ask } = await setup(true);

    expect(await ask("back")).toEqual({ ok: true, value: "locked" });
    expect(bastion.getFlag(M, "turnRecord")).toMatchObject({
      mode: "maintain",
    });
  });

  it("can't take Maintain back with the setting off", async () => {
    const { ask } = await setup(false, { changeOrders: false });

    expect(await ask("back")).toEqual({ ok: true, value: "locked" });
  });

  it("is refused while the owner can't reach the hirelings, as a cancel is", async () => {
    // Arrange
    const { bastion, ask } = await setup();
    await bastion.setFlag(M, "presence", { away: true, canCommunicate: false });

    // Act
    const answers = [await ask("back"), await ask("back", GM)];

    // Assert: the GM still can
    expect(answers).toEqual([
      refused("away"),
      { ok: true, value: "taken-back" },
    ]);
  });
});

describe("a GM's lock of Maintain", () => {
  it("rolls an open Maintain's event once, however often it locks", async () => {
    // Arrange
    const { bastion, deps, ask } = await setup();

    // Act
    const first = await ask("lock", GM);
    const second = await ask("lock", GM);

    // Assert
    expect(first).toEqual({ ok: true, value: { count: 0, maintain: true } });
    expect(second).toEqual({ ok: true, value: { count: 0, maintain: false } });
    expect(bastion.getFlag(M, "turnRecord")).toMatchObject({
      eventRolled: true,
    });
    expect(deps.rollEvent).toHaveBeenCalledOnce();
  });

  it("leaves a Maintain whose event was rolled alone", async () => {
    const { deps, ask } = await setup(true);

    await ask("lock", GM);

    expect(deps.rollEvent).not.toHaveBeenCalled();
  });
});
