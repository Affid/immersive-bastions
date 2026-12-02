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
    rollEvent: vi.fn(() => Promise.resolve("all-is-well")),
    // The GM's client, answering as its actions would.
    askGm: (action: string) =>
      Promise.resolve({
        ok: true as const,
        value: action === "maintain" ? "maintained" : true,
      }),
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

describe("rooms", () => {
  it("returns only the rooms this user may see", async () => {
    // Arrange: a bound region, and a player under GM-only visibility
    const { world, character } = await setup(false);
    const facility = character.items.find((i) => i.type === "facility");
    world.documents.set(facility?.uuid ?? "", facility);
    world.documents.set("Scene.s", {
      regions: {
        contents: [{ id: "r", getFlag: () => facility?.uuid, object: null }],
      },
    });
    const actions = createActions(() => ({
      port: world.port,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        overlayVisibility: "gm" as const,
      }),
      onError: vi.fn(),
      rollEvent: vi.fn(() => Promise.resolve()),
      askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
      isGM: () => false,
      isOwner: () => false,
      gm: memoryGmState(),
      serial: createSerializer(),
      canManage: () => false,
      canUserManage: () => false,
      recipients: () => [],
    }));

    // Act and assert
    expect(actions.rooms("Scene.s")).toEqual([]);
    expect(actions.rooms("Scene.missing")).toEqual([]);
  });
});

describe("console", () => {
  it("opens the Turn Console through the given opener", async () => {
    // Arrange
    const { world } = await setup();
    const openConsole = vi.fn(() => true);
    const actions = createActions(() => ({
      port: world.port,
      settings: () => DEFAULT_SETTINGS,
      onError: vi.fn(),
      rollEvent: vi.fn(() => Promise.resolve()),
      askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
      isGM: () => true,
      isOwner: () => true,
      gm: memoryGmState(),
      serial: createSerializer(),
      canManage: () => true,
      canUserManage: () => true,
      recipients: () => [],
      openConsole,
    }));

    // Act
    const opened = actions.console();

    // Assert
    expect(opened).toBe(true);
    expect(openConsole).toHaveBeenCalledTimes(1);
  });

  it("says it can't open without an opener", async () => {
    const { actions } = await setup();

    expect(actions.console()).toBe(false);
    expect(actions.roster("Actor.any")).toBe(false);
    expect(actions.presets("Scene.s.Region.r")).toBe(false);
    expect(actions.open("Actor.any")).toBe(false);
    expect(actions.slotTable()).toBe(false);
    expect(actions.charmItems()).toBe(false);
    expect(actions.adopt()).toBe(false);
    expect(actions.facilityItems()).toBe(false);
  });

  it("opens a character's roster and a room's presets through their openers", () => {
    // Arrange
    const world = fakeWorld();
    const openRoster = vi.fn(() => true);
    const openPresets = vi.fn(() => true);
    const openBastion = vi.fn(() => true);
    const actions = createActions(() => ({
      port: world.port,
      settings: () => DEFAULT_SETTINGS,
      onError: vi.fn(),
      rollEvent: vi.fn(() => Promise.resolve()),
      askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
      isGM: () => false,
      isOwner: () => true,
      gm: memoryGmState(),
      serial: createSerializer(),
      canManage: () => true,
      canUserManage: () => true,
      recipients: () => [],
      openRoster,
      openPresets,
      openBastion,
    }));

    // Act and assert
    expect(actions.roster("Actor.hero")).toBe(true);
    expect(openRoster).toHaveBeenCalledWith("Actor.hero");
    expect(actions.presets("Scene.s.Region.r")).toBe(true);
    expect(openPresets).toHaveBeenCalledWith("Scene.s.Region.r");
    expect(actions.open("Actor.hero", "staff")).toBe(true);
    expect(openBastion).toHaveBeenCalledWith("Actor.hero", "staff");
  });

  it("opens the slot table through its opener, which answers for a GM only", () => {
    // Arrange
    const world = fakeWorld();
    const gm = { value: true };
    const openSlotTable = vi.fn(() => gm.value);
    const actions = createActions(() => ({
      port: world.port,
      settings: () => DEFAULT_SETTINGS,
      onError: vi.fn(),
      rollEvent: vi.fn(() => Promise.resolve()),
      askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
      isGM: () => gm.value,
      isOwner: () => true,
      gm: memoryGmState(),
      serial: createSerializer(),
      canManage: () => true,
      canUserManage: () => true,
      recipients: () => [],
      openSlotTable,
    }));

    // Act
    const forGm = actions.slotTable();
    gm.value = false;
    const forPlayer = actions.slotTable();

    // Assert
    expect(forGm).toBe(true);
    expect(forPlayer).toBe(false);
    expect(openSlotTable).toHaveBeenCalledTimes(2);
  });
});

describe("api.bastion.charmItems", () => {
  it("asks the charm items opener", () => {
    const world = fakeWorld();
    const openCharmItems = vi.fn(() => true);
    const actions = createActions(() => ({
      port: world.port,
      settings: () => DEFAULT_SETTINGS,
      onError: vi.fn(),
      rollEvent: vi.fn(() => Promise.resolve()),
      askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
      isGM: () => true,
      isOwner: () => true,
      gm: memoryGmState(),
      serial: createSerializer(),
      canManage: () => true,
      canUserManage: () => true,
      recipients: () => [],
      openCharmItems,
      openAdoption: () => true,
      openFacilityItems: () => true,
    }));
    expect(actions.charmItems()).toBe(true);
    expect(openCharmItems).toHaveBeenCalledTimes(1);
    expect(actions.adopt()).toBe(true);
    expect(actions.facilityItems()).toBe(true);
  });
});
