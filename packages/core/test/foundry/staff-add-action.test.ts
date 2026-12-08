import { describe, expect, it, vi } from "vitest";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { refused } from "../../src/foundry/gm-request.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import {
  STAFF_ADD_ACTION,
  staffAddAction,
  type StaffAddEnv,
} from "../../src/foundry/staff-add-action.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const PLAYER: Caller = { id: "player1", isGM: false };

async function setUp() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  const staffAdd = vi.fn(() =>
    Promise.resolve({ ok: true as const, value: "hired" }),
  );
  const env: StaffAddEnv = {
    port: world.port,
    userOwns: (userId, actor) => actor.ownership[userId] === 3,
    gmState: memoryGmState(),
    services: vi.fn<LoadServices>(() =>
      Promise.resolve({ ...gmServices, staffAdd }),
    ),
  };
  return { world, character, facility, bastion, env, staffAdd };
}

describe("staffAddAction", () => {
  it("has a short name", () => {
    expect(STAFF_ADD_ACTION).toBe("staffAdd");
  });

  it("checks who asks before it queues anything", async () => {
    // Arrange
    const { world, character, env } = await setUp();
    const { character: homeless } = characterWithFacility(world);
    world.documents.set(homeless.uuid, homeless);
    const action = staffAddAction(env);
    const raw = (uuid: unknown) => ({ characterUuid: uuid, roomId: "r" });

    // Act and Assert
    expect(action(raw(character.uuid), { id: "p2", isGM: false })).toEqual(
      refused("forbidden"),
    );
    expect(action(raw("Actor.x y"), PLAYER)).toEqual(refused("malformed"));
    expect(action(null, PLAYER)).toEqual(refused("malformed"));
    expect(action(raw("Actor.gone"), PLAYER)).toEqual(refused("missing"));
    expect(action(raw(homeless.uuid), PLAYER)).toEqual(refused("no-bastion"));
    expect(env.services).not.toHaveBeenCalled();
  });

  it("runs in the character's queue and hands the rest to the GM's services", async () => {
    // Arrange
    const { character, facility, bastion, env, staffAdd } = await setUp();
    const raw = { characterUuid: character.uuid, roomId: facility.id };

    // Act
    const prepared = staffAddAction(env)(raw, PLAYER);
    const answer = "run" in prepared ? await prepared.run() : prepared;

    // Assert
    expect("key" in prepared && prepared.key).toBe(character.uuid);
    expect(answer).toEqual({ ok: true, value: "hired" });
    expect(staffAdd).toHaveBeenCalledWith(
      { character, bastion },
      raw,
      PLAYER,
      env,
    );
  });
});
