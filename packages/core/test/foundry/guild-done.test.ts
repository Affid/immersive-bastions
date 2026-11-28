import { describe, expect, it } from "vitest";
import { guildDone } from "../../src/foundry/guild-done.ts";
import type { CircleDeps } from "../../src/foundry/circle.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  chooseRecruit,
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeItem,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const T = `${M}.guild`;

interface Card {
  readonly speaker: { readonly actor: string; readonly alias: string };
  readonly whisper: readonly string[];
  readonly content: string;
  readonly flags: Record<string, Record<string, unknown>>;
}

/** A character with a Guildhall named "Hall <b>" and a bastion. */
async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "guildhall");
  facility.name = "Hall <b>";
  const bastion = await ensureStorage(world, character);
  const deps: CircleDeps = {
    port: world.port,
    recipients: () => ["gm1", "player1"],
  };
  const done = () => guildDone(facility as unknown as FacilityItem, deps);
  return { world, character, facility, bastion, deps, done };
}

const cards = (world: FakeWorld) => world.messages as Card[];

const recorded = (world: FakeWorld, facility: FakeItem, guild: string) =>
  chooseRecruit(world, facility, { kind: "guild", guild });

describe("guildDone", () => {
  it("pays the bakers' 500 gp into the purse and tells the owners and GMs", async () => {
    // Arrange
    const { world, character, facility, bastion, done } = await setup();
    await bastion.update({ "system.currency.gp": 20 });
    await recorded(world, facility, "bakers");
    const before = bastion.updates.length;

    // Act
    await done();

    // Assert
    expect(bastion.system.currency).toMatchObject({ gp: 520 });
    expect(bastion.updates.slice(before)).toEqual([
      { "system.currency.gp": 520 },
    ]);
    const [card] = cards(world);
    expect(card?.whisper).toEqual(["gm1", "player1"]);
    expect(card?.speaker).toEqual({ actor: character.id, alias: "Hall <b>" });
    expect(card?.content).toContain(`${T}.gold`);
    expect(card?.content).toContain("&quot;gold&quot;:&quot;500&quot;");
    expect(card?.content).toContain("Hall &lt;b&gt;");
    expect(card?.flags[M]).toMatchObject({ card: "guild" });
  });

  it("puts the brewers' 50 barrels of ale in the Guildhall's storage", async () => {
    // Arrange
    const { world, facility, bastion, done } = await setup();
    await recorded(world, facility, "brewers");

    // Act
    await done();

    // Assert
    const container = bastion.items.find(
      (i) =>
        i.type === "container" &&
        i.getFlag(M, "facilityUuid") === facility.uuid,
    );
    const barrels = bastion.items.filter((i) => i.type === "loot");
    expect(container).toBeDefined();
    expect(barrels).toHaveLength(1);
    expect(barrels[0]?.name).toBe(`${T}.barrel`);
    expect(barrels[0]?.system).toMatchObject({
      quantity: 50,
      price: { value: 10, denomination: "gp" },
      container: container?.id,
    });
    const [card] = cards(world);
    expect(card?.content).toContain(`${T}.goods`);
    expect(card?.content).toContain("&quot;count&quot;:&quot;50&quot;");
    expect(card?.content).toContain("&quot;gold&quot;:&quot;10&quot;");
  });

  it("uses the room's storage when it has one already", async () => {
    const { world, facility, bastion, done } = await setup();
    await recorded(world, facility, "brewers");
    await bastion.createEmbeddedDocuments("Item", [
      { type: "container", flags: { [M]: { facilityUuid: facility.uuid } } },
    ]);

    await done();

    expect(bastion.items.filter((i) => i.type === "container")).toHaveLength(1);
  });

  it.each(["adventurers", "masons", "shipbuilders", "thieves"])(
    "leaves the %s guild's result to the GM, on a card",
    async (guild) => {
      const { world, facility, bastion, done } = await setup();
      await recorded(world, facility, guild);
      const before = bastion.updates.length;

      await done();

      expect(cards(world)[0]?.content).toContain(`${T}.gm.${guild}`);
      expect(bastion.updates.length).toBe(before);
      expect(bastion.items.all).toHaveLength(0);
    },
  );

  it("reads the guild from the order record, never from the facility", async () => {
    const { world, facility, bastion, done } = await setup();
    await recorded(world, facility, "bakers");
    await facility.setFlag(M, "guild", "brewers");

    await done();

    expect(bastion.system.currency).toMatchObject({ gp: 500 });
    expect(bastion.items.all).toHaveLength(0);
  });

  it("says the assignment is done for the GM to settle without a guild record", async () => {
    // Arrange
    const { world, facility, done } = await setup();
    await facility.setFlag(M, "guild", "bakers");
    await chooseRecruit(world, facility, { kind: "lieutenant" });

    // Act
    await done();

    // Assert
    const [card] = cards(world);
    expect(card?.content).toContain(`${T}.unknown`);
    expect(card?.content).not.toContain(`${T}.gold`);
  });

  it("still posts its card without a bastion, writing nothing", async () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "guildhall");
    const deps = { port: world.port, recipients: () => ["gm1"] };

    await guildDone(facility as unknown as FacilityItem, deps);

    expect(cards(world)[0]?.content).toContain(`${T}.unknown`);
    expect(world.actors.filter((a) => a.type === "group")).toHaveLength(0);
  });

  it("does nothing for a facility no character holds", async () => {
    const { world, facility, deps } = await setup();
    facility.parent = null;

    await guildDone(facility as unknown as FacilityItem, deps);

    expect(world.messages).toEqual([]);
  });
});

describe("guildDone: names in the card", () => {
  it("puts no enricher syntax from the room's name in it", async () => {
    // Arrange: one Guildhall with a guild recorded, one without
    const named = await setup();
    const unnamed = await setup();
    for (const { facility } of [named, unnamed])
      facility.name = "Hall [[/r 1d20]] @Embed[Actor.x]{y}";
    await recorded(named.world, named.facility, "thieves");

    // Act
    await named.done();
    await unnamed.done();

    // Assert
    for (const { world } of [named, unnamed]) {
      const [card] = cards(world);
      expect(card?.content).not.toMatch(/\[\[|@Embed/);
      expect(card?.content).toContain("Hall /r 1d20 EmbedActor.xy");
      expect(card?.speaker.alias).toBe("Hall /r 1d20 EmbedActor.xy");
    }
    expect(cards(named.world)[0]?.content).toContain(`${T}.gm.thieves`);
    expect(cards(unnamed.world)[0]?.content).toContain(`${T}.unknown`);
  });
});
