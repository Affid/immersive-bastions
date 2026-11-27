import { describe, expect, it, vi } from "vitest";
import { createActions } from "../../src/foundry/actions.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

async function setup(gm = true) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  await ensureStorage(world, character);
  world.documents.set(character.uuid, character);
  world.rolls.push([10]);
  const actions = createActions(() => ({
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, eventTable: "" }),
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    isGM: () => gm,
    isOwner: () => true,
    gm: memoryGmState(),
    serial: createSerializer(),
    canManage: () => true,
    canUserManage: () => true,
    recipients: () => [],
  }));
  return { world, character, actions };
}

describe("the module's bastion actions", () => {
  it("issue Maintain by character uuid", async () => {
    const { character, actions } = await setup();

    expect(await actions.maintain(character.uuid)).toBe("maintained");
    expect(await actions.maintain("Actor.nobody")).toBe("no-character");
  });

  it("set presence by character uuid", async () => {
    const { character, actions } = await setup();

    expect(
      await actions.setPresence(character.uuid, {
        away: true,
        canCommunicate: false,
        outOfCommission: false,
      }),
    ).toBe(true);
  });

  it("roll an event only for a GM", async () => {
    const gm = await setup(true);
    const player = await setup(false);

    expect(await gm.actions.rollEvent(gm.character.uuid)).toBe("all-is-well");
    expect(
      await player.actions.rollEvent(player.character.uuid),
    ).toBeUndefined();
  });
});
