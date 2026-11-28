import { describe, expect, it, vi } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import {
  closeBastionTurn,
  installTurnEngine,
  maintain,
  setPresence,
  setWalled,
  sweepPendingEvents,
  turnRefusal,
  type TurnDeps,
} from "../../src/foundry/turn-engine.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
type Listener = (...args: never[]) => unknown;

async function setup(
  settings: Partial<ModuleSettings> = {},
  roles = { gm: true, owner: true },
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  world.documents.set(character.uuid, character);
  const deps: TurnDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...settings }),
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => roles.gm,
    canManage: () => roles.gm || roles.owner,
    canUserManage: (userId) => userId === "owner",
    recipients: () => ["gm", "owner"],
  };
  const listeners = new Map<string, Listener>();
  installTurnEngine({ on: (hook, fn) => (listeners.set(hook, fn), 1) }, deps);
  const call = (hook: string, ...args: unknown[]) =>
    (listeners.get(hook) as (...a: unknown[]) => unknown)(...args);
  return { world, character, facility, bastion, deps, call };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("maintain", () => {
  it("issues Maintain and rolls the event once on the GM's client", async () => {
    const { character, bastion, deps } = await setup();

    expect(await maintain(character, deps)).toBe("maintained");
    expect(await maintain(character, deps)).toBe("maintained");

    expect(bastion.getFlag(M, "turnRecord")).toMatchObject({
      mode: "maintain",
      eventRolled: true,
    });
    expect(deps.rollEvent).toHaveBeenCalledOnce();
  });

  it("rolls once even when two clicks arrive together", async () => {
    const { character, deps } = await setup();

    await Promise.all([maintain(character, deps), maintain(character, deps)]);

    expect(deps.rollEvent).toHaveBeenCalledOnce();
  });

  it("leaves the roll to the active GM's client on a player's", async () => {
    const { world, character, bastion, deps } = await setup();
    world.gm = false;

    await maintain(character, deps);

    expect(deps.rollEvent).not.toHaveBeenCalled();
    expect(bastion.getFlag(M, "eventPending")).toBe(true);
  });

  it("refuses someone who isn't the owner or a GM, and after orders", async () => {
    const stranger = await setup({}, { gm: false, owner: false });
    expect(await maintain(stranger.character, stranger.deps)).toBe("forbidden");

    const { character, bastion, deps } = await setup();
    await bastion.setFlag(M, "turnRecord", {
      mode: "orders",
      eventRolled: false,
      idleTurns: 0,
    });
    expect(await maintain(character, deps)).toBe("orders-given");
  });
});

describe("setPresence and setWalled", () => {
  it("refuses orders while the owner is away without magic", async () => {
    const { character, deps } = await setup();

    await setPresence(character, { away: true }, deps);

    expect(turnRefusal(character, deps)).toBe("away");
  });

  it("lets only a GM mark the owner out of commission", async () => {
    const player = await setup({}, { gm: false, owner: true });
    expect(
      await setPresence(
        player.character,
        { outOfCommission: true },
        player.deps,
      ),
    ).toBe(false);
    expect(turnRefusal(player.character, player.deps)).toBeUndefined();

    const { character, deps } = await setup();
    await setPresence(character, { outOfCommission: true }, deps);
    expect(turnRefusal(character, deps)).toBe("out-of-commission");
  });

  it("keeps out of commission out of the owner's flags", async () => {
    // Arrange: a player forges the flag on their own bastion
    const { character, bastion, deps } = await setup();
    await bastion.setFlag(M, "presence", {
      away: false,
      canCommunicate: false,
      outOfCommission: true,
    });

    // Act and assert: the GM's state decides
    expect(turnRefusal(character, deps)).toBeUndefined();
  });

  it("lets only a GM mark the bastion walled", async () => {
    const player = await setup({}, { gm: false, owner: true });
    expect(await setWalled(player.character, true, player.deps)).toBe(false);

    const { character, bastion, deps } = await setup();
    expect(await setWalled(character, true, deps)).toBe(true);
    expect(deps.gm.get(bastion.id).walled).toBe(true);
  });
});

describe("closeBastionTurn", () => {
  it("maintains an undecided turn, rolls its event and starts the next turn", async () => {
    const { character, bastion, deps } = await setup();

    await closeBastionTurn(character, deps);

    expect(deps.rollEvent).toHaveBeenCalledOnce();
    expect(bastion.getFlag(M, "turnRecord")).toEqual({
      mode: "undecided",
      eventRolled: false,
      idleTurns: 0,
    });
    expect(deps.gm.get(bastion.id).turn).toBe(1);
  });

  it("doesn't roll the turn's event again when the owner resets their record", async () => {
    // Arrange: Maintain rolled this turn's event, then the record is forged
    const { character, bastion, deps } = await setup();
    await maintain(character, deps);
    await bastion.setFlag(M, "turnRecord", {
      mode: "undecided",
      eventRolled: false,
      idleTurns: 0,
    });

    // Act
    await closeBastionTurn(character, deps);

    // Assert
    expect(deps.rollEvent).toHaveBeenCalledOnce();
  });

  it("rolls nothing after an Orders turn", async () => {
    const { character, bastion, deps } = await setup();
    await bastion.setFlag(M, "turnRecord", {
      mode: "orders",
      eventRolled: false,
      idleTurns: 0,
    });

    await closeBastionTurn(character, deps);

    expect(deps.rollEvent).not.toHaveBeenCalled();
  });

  it("whispers neglect to the owner and the GM, and abandons once", async () => {
    // Arrange: a level 1 owner, out of commission
    const { world, character, bastion, deps } = await setup();
    await character.update({ "system.details.level": 1 });
    await setPresence(character, { outOfCommission: true }, deps);

    // Act
    await closeBastionTurn(character, deps);
    await closeBastionTurn(character, deps);

    // Assert
    const whispers = world.messages.filter((m) => "whisper" in m);
    expect(whispers).toHaveLength(1);
    expect(whispers[0]).toMatchObject({ whisper: ["gm", "owner"] });
    expect(deps.gm.get(bastion.id)).toMatchObject({ abandoned: true });
  });
});

describe("the order pipeline", () => {
  const activityOf = (facility: { id: string; parent: unknown }) => ({
    type: "order",
    order: "craft",
    item: facility,
  });

  it("refuses orders on a Maintain turn", async () => {
    const { facility, bastion, call } = await setup();
    await bastion.setFlag(M, "turnRecord", {
      mode: "maintain",
      eventRolled: true,
      idleTurns: 0,
    });

    expect(call("dnd5e.preUseActivity", activityOf(facility))).toBe(false);
  });

  it("makes it an Orders turn once an order is issued", async () => {
    const { facility, bastion, call } = await setup();

    call("dnd5e.postUseActivity", activityOf(facility));
    await flush();

    expect(bastion.getFlag(M, "turnRecord")).toMatchObject({ mode: "orders" });
  });
});

describe("events asked for on a player's client", () => {
  const request = { flags: { [M]: { eventPending: true } } };

  it("are rolled by the active GM's client for the owner's request", async () => {
    const { character, bastion, deps, call } = await setup();
    await bastion.setFlag(M, "eventPending", true);

    call("updateActor", bastion, request, {}, "owner");
    await flush();

    expect(bastion.getFlag(M, "eventPending")).toBeUndefined();
    expect(deps.rollEvent).toHaveBeenCalledWith(character);
  });

  it("are ignored when a stranger forged them", async () => {
    const { bastion, deps, call } = await setup();
    await bastion.setFlag(M, "eventPending", true);

    call("updateActor", bastion, request, {}, "stranger");
    await flush();

    expect(deps.rollEvent).not.toHaveBeenCalled();
  });

  it("are ignored on an actor that isn't the character's bastion", async () => {
    // Arrange: a forged pointer to the victim's character on another actor
    const { world, character, deps, call } = await setup();
    const forged = await world.port.createActor({
      name: "Fake",
      flags: { [M]: { ownerUuid: character.uuid, eventPending: true } },
    });

    call("updateActor", forged, request, {}, "owner");
    await flush();

    expect(deps.rollEvent).not.toHaveBeenCalled();
  });

  it("are picked up when the GM comes online", async () => {
    const { character, bastion, deps } = await setup();
    await bastion.setFlag(M, "eventPending", true);

    await sweepPendingEvents([character], deps);

    expect(deps.rollEvent).toHaveBeenCalledOnce();
    expect(bastion.getFlag(M, "eventPending")).toBeUndefined();
  });

  it("ignore other updates of the bastion", async () => {
    const { bastion, deps, call } = await setup();

    call("updateActor", bastion, { name: "x" }, {}, "owner");
    await flush();

    expect(deps.rollEvent).not.toHaveBeenCalled();
  });
});
