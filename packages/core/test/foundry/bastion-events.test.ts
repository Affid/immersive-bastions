import { describe, expect, it } from "vitest";
import { rollBastionEvent } from "../../src/foundry/bastion-events.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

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
    settings: () => ({ ...DEFAULT_SETTINGS, eventTable: "" }),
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
      draw: () =>
        Promise.resolve({
          roll: { total: 99 },
          results: [{ id: "RbfXBaEb7ttisG9J" }],
        }),
    });
    world.rolls.push([2, 3, 4, 5, 6, 6]);

    const kind = await rollBastionEvent(character, {
      port: world.port,
      settings: () => ({ ...DEFAULT_SETTINGS, eventTable: "RollTable.events" }),
    });

    expect(kind).toBe("attack");
  });

  it("applies an attack: a defender lost for each 1", async () => {
    const { world, character, facility, deps } = await setup();
    world.rolls.push([52], [1, 4, 4, 5, 6, 2]);

    await rollBastionEvent(character, deps);

    expect(facility.system.defenders).toMatchObject({ value: ["Actor.d2"] });
    expect(card(world).content).toContain("events.attack.deaths");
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
    const { world, character, bastion, deps } = await setup();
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
        settings: () => DEFAULT_SETTINGS,
      }),
    ).toBeUndefined();
  });
});
