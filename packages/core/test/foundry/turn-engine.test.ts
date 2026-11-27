import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import {
  closeBastionTurn,
  installTurnEngine,
  maintain,
  setPresence,
  turnRefusal,
  type TurnDeps,
} from "../../src/foundry/turn-engine.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
type Listener = (...args: never[]) => unknown;

async function setup(settings: Partial<ModuleSettings> = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  const deps: TurnDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...settings }),
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
  };
  const listeners = new Map<string, Listener>();
  installTurnEngine({ on: (hook, fn) => (listeners.set(hook, fn), 1) }, deps);
  const call = (hook: string, ...args: unknown[]) =>
    (listeners.get(hook) as (...a: unknown[]) => unknown)(...args);
  return { world, character, facility, bastion, deps, call };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("maintain", () => {
  it("issues Maintain and rolls the event at once on the GM's client", async () => {
    const { character, bastion, deps } = await setup();

    expect(await maintain(character, deps)).toBe("maintained");
    expect(bastion.getFlag(M, "turnRecord")).toMatchObject({
      mode: "maintain",
      eventRolled: true,
    });
    expect(deps.rollEvent).toHaveBeenCalledWith(character);
  });

  it("leaves the roll to the active GM's client on a player's", async () => {
    const { world, character, bastion, deps } = await setup();
    world.gm = false;

    await maintain(character, deps);

    expect(deps.rollEvent).not.toHaveBeenCalled();
    expect(bastion.getFlag(M, "eventPending")).toBe(true);
  });

  it("refuses once orders were given this turn", async () => {
    const { character, bastion, deps } = await setup();
    await bastion.setFlag(M, "turnRecord", {
      mode: "orders",
      eventRolled: false,
      idleTurns: 0,
    });

    expect(await maintain(character, deps)).toBe("orders-given");
    expect(deps.rollEvent).not.toHaveBeenCalled();
  });
});

describe("turnRefusal and setPresence", () => {
  it("refuses orders while the owner is away without magic", async () => {
    const { world, character } = await setup();

    await setPresence(
      character,
      { away: true, canCommunicate: false, outOfCommission: false },
      world.port,
    );

    expect(turnRefusal(character, world.port)).toBe("away");
  });

  it("lets orders through for a present owner", async () => {
    const { world, character } = await setup();

    expect(turnRefusal(character, world.port)).toBeUndefined();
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

  it("warns about neglect for an owner out of commission", async () => {
    // Arrange: a level 2 owner, so the first idle turn already warns
    const { world, character, bastion, deps } = await setup();
    await character.update({ "system.details.level": 2 });
    await bastion.setFlag(M, "presence", {
      away: false,
      canCommunicate: false,
      outOfCommission: true,
    });

    await closeBastionTurn(character, deps);

    expect(world.notices.some((n) => n.message.includes("turns.neglect"))).toBe(
      true,
    );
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

    expect(call("dnd5e.preUseActivity", activityOf(facility))).toBeUndefined();
    call("dnd5e.postUseActivity", activityOf(facility));
    await flush();

    expect(bastion.getFlag(M, "turnRecord")).toMatchObject({ mode: "orders" });
  });

  it("rolls an event a player asked for, on the active GM's client", async () => {
    const { character, bastion, deps, call } = await setup();
    await bastion.setFlag(M, "eventPending", true);
    deps.port.fromUuidSync = () => character;

    call("updateActor", bastion);
    await flush();

    expect(bastion.getFlag(M, "eventPending")).toBeUndefined();
    expect(deps.rollEvent).toHaveBeenCalledWith(character);
  });
});
