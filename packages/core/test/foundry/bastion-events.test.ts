import { describe, expect, it, vi } from "vitest";
import {
  applyRolledEvent,
  rollBastionEvent,
} from "../../src/foundry/bastion-events.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

/** Events apply at once here; held events are in event-held.test.ts. */
const SETTINGS = { ...DEFAULT_SETTINGS, confirmEvents: false };
const gmIds = () => ["gm1"];

const M = "immersive-bastions";

/** A world without the DMG table: events come from a plain d100. */
async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    defenders: { value: ["Actor.d1", "Actor.d2"], max: 12 },
  });
  const bastion = await ensureStorage(world, character);
  const deps = {
    port: world.port,
    settings: () => ({ ...SETTINGS, eventTable: "" }),
    gmIds,
  };
  return { world, character, facility, bastion, deps };
}

const card = (world: ReturnType<typeof fakeWorld>) =>
  world.messages.at(-1) as {
    content: string;
    flags: Record<string, Record<string, unknown>>;
  };

describe("rollBastionEvent", () => {
  it("rolls a d100 without a table and posts the event's card", async () => {
    const { world, character, deps } = await setup();
    world.rolls.push([10]);

    expect(await rollBastionEvent(character, deps)).toBe("all-is-well");
    expect(card(world).flags[M]).toMatchObject({
      card: "event",
      event: "all-is-well",
    });
  });

  it("draws from the configured table and reads its result", async () => {
    const { world, character } = await setup();
    world.documents.set("RollTable.events", {
      documentName: "RollTable",
      draw: () =>
        Promise.resolve({
          roll: { total: 99 },
          results: [{ id: "RbfXBaEb7ttisG9J" }],
        }),
    });
    world.rolls.push([2, 3, 4, 5, 6, 6]);

    const kind = await rollBastionEvent(character, {
      port: world.port,
      settings: () => ({ ...SETTINGS, eventTable: "RollTable.events" }),
      gmIds,
    });

    expect(kind).toBe("attack");
  });

  it("falls back to its own d100 for a table it doesn't know, or one that fails", async () => {
    // Arrange: a custom table with unknown results, then a broken one
    const { world, character } = await setup();
    const settings = () => ({
      ...SETTINGS,
      eventTable: "RollTable.custom",
    });
    world.documents.set("RollTable.custom", {
      documentName: "RollTable",
      draw: () =>
        Promise.resolve({
          roll: { total: 3 },
          results: [{ id: "custom0000000001" }],
        }),
    });
    world.rolls.push([66], [1]);

    // Act
    const unknown = await rollBastionEvent(character, {
      port: world.port,
      settings,
      gmIds,
    });
    world.documents.set("RollTable.custom", {
      documentName: "RollTable",
      draw: () => Promise.reject(new Error("broken")),
    });
    world.rolls.push([10]);
    const broken = await rollBastionEvent(character, {
      port: world.port,
      settings,
      gmIds,
    });

    // Assert: the module's d100 said visitors (66), then all is well (10)
    expect(unknown).toBe("friendly-visitors");
    expect(broken).toBe("all-is-well");
  });

  it("ignores a document that isn't a RollTable", async () => {
    const { world, character } = await setup();
    world.documents.set("Cards.deck", {
      documentName: "Cards",
      draw: () => Promise.resolve({}),
    });
    world.rolls.push([10]);

    const kind = await rollBastionEvent(character, {
      port: world.port,
      settings: () => ({ ...SETTINGS, eventTable: "Cards.deck" }),
      gmIds,
    });

    expect(kind).toBe("all-is-well");
  });

  it("rolls two fewer dice against a walled bastion", async () => {
    const { world, character, facility } = await setup();
    world.rolls.push([52], [1, 1, 1, 1]);

    await rollBastionEvent(character, {
      port: world.port,
      settings: () => ({ ...SETTINGS, eventTable: "" }),
      gmIds,
      walled: () => true,
    });

    // Two defenders, four dice of 1: both die
    expect(facility.system.defenders).toMatchObject({ value: [] });
    expect(card(world).content).toContain("4d6");
  });

  it("rolls a die fewer for each War Room lieutenant", async () => {
    const { world, character, deps } = await setup();
    character.addItem({
      name: "War Room",
      type: "facility",
      system: {
        type: { value: "special", subtype: "warRoom" },
        hirelings: { value: ["Actor.l1", "Actor.l2", "Actor.l3"], max: 10 },
      },
    });
    world.rolls.push([52], [6, 6, 6]);

    await rollBastionEvent(character, deps);

    expect(card(world).content).toContain("3d6");
  });

  it("applies an attack: a defender lost for each 1", async () => {
    const { world, character, facility, deps } = await setup();
    world.rolls.push([52], [1, 4, 4, 5, 6, 2]);

    await rollBastionEvent(character, deps);

    expect(facility.system.defenders).toMatchObject({ value: ["Actor.d2"] });
    expect(card(world).content).toContain("events.attack.deaths");
  });

  it("ends the visits after an attack's card, and only after an attack", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    const cardsAtAttack: number[] = [];
    const onAttack = vi.fn((_c: unknown, _b: unknown) => {
      cardsAtAttack.push(world.messages.length);
      return Promise.resolve();
    });
    world.rolls.push([52], [4, 4, 4, 5, 6, 2], [10]);

    // Act: an attack, then all is well
    await rollBastionEvent(character, { ...deps, onAttack });
    await rollBastionEvent(character, { ...deps, onAttack });

    // Assert
    expect(onAttack.mock.calls).toEqual([[character, bastion, undefined]]);
    expect(cardsAtAttack).toEqual([1]);
  });

  it("tells the attack's turn: rolled now, or when it was held", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    const onAttack = vi.fn((_c: unknown, _b: unknown, _t?: number) =>
      Promise.resolve(),
    );
    const now = { ...deps, onAttack, turnOf: () => 6 };
    world.rolls.push([52], [4, 4, 4, 5, 6, 2], [4, 4, 4, 5, 6, 2]);

    // Act
    await rollBastionEvent(character, now);
    await applyRolledEvent("attack", character, bastion, now, true, 5);

    // Assert
    expect(onAttack.mock.calls).toEqual([
      [character, bastion, 6],
      [character, bastion, 5],
    ]);
  });

  it("marks a Menagerie creature killed in an attack dead and keeps its actor", async () => {
    // Arrange: the first defender is one of the module's creatures
    const { world, character, facility, deps } = await setup();
    const bear = new FakeActor({
      name: "Brown Bear",
      type: "npc",
      flags: { [M]: { ownerUuid: character.uuid, role: "creature" } },
    });
    world.documents.set(bear.uuid, bear);
    (facility.system.defenders as { value: string[] }).value = [
      bear.uuid,
      "Actor.d2",
    ];
    world.rolls.push([52], [1, 4, 4, 5, 6, 2]);

    // Act
    await rollBastionEvent(character, deps);

    // Assert
    expect(facility.system.defenders).toMatchObject({ value: ["Actor.d2"] });
    expect(bear.getFlag(M, "status")).toBe("dead");
    expect(bear.deleted).toBe(false);
  });

  it("removes the dead even when marking a creature dead fails", async () => {
    // Arrange
    const { world, character, facility, deps } = await setup();
    const bear = new FakeActor({
      name: "Brown Bear",
      type: "npc",
      flags: { [M]: { ownerUuid: character.uuid, role: "creature" } },
    });
    bear.setFlag = () => Promise.reject(new Error("offline"));
    world.documents.set(bear.uuid, bear);
    (facility.system.defenders as { value: string[] }).value = [
      bear.uuid,
      "Actor.d2",
    ];
    world.rolls.push([52], [1, 4, 4, 5, 6, 2]);

    // Act
    await rollBastionEvent(character, deps).catch(() => undefined);

    // Assert
    expect(facility.system.defenders).toMatchObject({ value: ["Actor.d2"] });
  });

  it("shuts a facility down when the attack leaves no defenders", async () => {
    const { world, character, facility, deps } = await setup();
    world.rolls.push([52], [1, 1, 1, 6, 6, 6]);

    await rollBastionEvent(character, deps);

    expect(facility.system.defenders).toMatchObject({ value: [] });
    expect(facility.system.disabled).toBe(true);
  });

  it("puts visitors' gold in the bastion's purse", async () => {
    const { world, character, bastion, deps } = await setup();
    world.rolls.push([65], [3]);

    await rollBastionEvent(character, deps);

    expect(bastion.system.currency).toMatchObject({ gp: 300 });
  });

  it("records a friendly monster guest", async () => {
    const { world, character, bastion, deps } = await setup();
    world.rolls.push([74], [4]);

    await rollBastionEvent(character, deps);

    expect(bastion.getFlag(M, "guests")).toEqual({
      mercenaries: 0,
      monster: true,
    });
  });

  it("puts an art object treasure in general storage", async () => {
    const { world, character, bastion, deps } = await setup();
    world.rolls.push([100], [50]);

    await rollBastionEvent(character, deps);

    const art = bastion.items.find((i) => i.type === "loot");
    expect(art?.system).toMatchObject({
      price: { value: 250, denomination: "gp" },
    });
  });

  it("shuts a room down when its hirelings are lost", async () => {
    const { world, character, facility, deps } = await setup();
    world.rolls.push([78]);

    await rollBastionEvent(character, deps);

    expect(facility.system.disabled).toBe(true);
  });

  it("offers a criminal hireling's bribe as a ledger entry on the card", async () => {
    const { world, character, facility, bastion, deps } = await setup();
    await facility.update({
      "system.hirelings": { value: ["Actor.h1"], max: 1 },
    });
    world.rolls.push([57], [2]);

    await rollBastionEvent(character, deps);

    const ledgerId = card(world).flags[M]?.ledgerId as string;
    expect(bastion.getFlag(M, `ledger.${ledgerId}`)).toMatchObject({
      source: "bribe",
      amountGp: 200,
      status: "awaiting",
    });
  });

  it("does nothing without a bastion actor", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    expect(
      await rollBastionEvent(character, {
        port: world.port,
        settings: () => SETTINGS,
        gmIds,
      }),
    ).toBeUndefined();
  });
});

describe("the event card's turn", () => {
  it("carries the GM's turn count, but not when a GM confirms it later", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    const counted = { ...deps, turnOf: () => 6 };

    // Act
    await applyRolledEvent("all-is-well", character, bastion, counted);
    const rolled = card(world).flags[M]?.turn;
    await applyRolledEvent("all-is-well", character, bastion, counted, true);
    const confirmed = card(world).flags[M];

    // Assert
    expect(rolled).toBe(6);
    expect(confirmed).not.toHaveProperty("turn");
  });
});
