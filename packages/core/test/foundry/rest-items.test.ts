import { describe, expect, it } from "vitest";
import { SECONDS_PER_DAY } from "../../src/domain/time.ts";
import {
  charmItemData,
  giveCharm,
  giveCharmOnce,
  giveTheaterDie,
  heldCharms,
  restItemOf,
  theaterDieData,
} from "../../src/foundry/rest-items.ts";
import { FakeActor, FakeItem, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const HEROISM = "Compendium.dnd5e.equipment24.Item.dmgPotionOfHeroi";

type Data = Record<string, unknown>;

function heroismPotion(): { toObject(): Data } {
  return {
    toObject: () => ({
      _id: "dmgPotionOfHeroi",
      name: "Potion of Heroism",
      type: "consumable",
      system: {
        activities: {
          heal1: {
            _id: "heal1",
            type: "heal",
            healing: { bonus: "10", types: ["temphp"] },
            effects: [],
            consumption: { targets: [] },
          },
        },
      },
      effects: [
        { _id: "bless1", name: "Blessed", transfer: false },
        { _id: "aura1", name: "Aura", transfer: true },
      ],
    }),
  };
}

const activities = (data: Data): Data[] =>
  Object.values((data.system as { activities: Data }).activities) as Data[];

describe("charmItemData, built in", () => {
  it("builds a charm feat that casts dnd5e's spell without a slot", async () => {
    // Arrange
    const world = fakeWorld();

    // Act
    const data = (await charmItemData("arcaneStudy", "f1", {
      port: world.port,
      picks: {},
    })) as Data;

    // Assert
    expect(data).toMatchObject({
      name: `${M}.rests.charm.arcaneStudy.name`,
      type: "feat",
      system: {
        type: { value: "supernaturalGift", subtype: "charm" },
        uses: { max: "1", spent: 0, recovery: [] },
      },
      flags: {
        [M]: {
          restItem: {
            kind: "charm",
            key: "arcaneStudy",
            facilityId: "f1",
            expiresAt: 1000 + 7 * SECONDS_PER_DAY,
          },
        },
      },
    });
    const [cast] = activities(data);
    expect(cast).toMatchObject({
      type: "cast",
      consumption: {
        spellSlot: false,
        targets: [{ type: "itemUses", value: "1" }],
      },
      spell: {
        uuid: "Compendium.dnd5e.spells24.Item.phbsplIdentify00",
        properties: ["material"],
        spellbook: true,
      },
    });
  });

  it("gives Darkvision three uses and no end", async () => {
    const world = fakeWorld();
    const data = (await charmItemData("darkvision", null, {
      port: world.port,
      picks: {},
    })) as Data;
    expect(data).toMatchObject({
      system: { uses: { max: "3" } },
      flags: { [M]: { restItem: { facilityId: null, expiresAt: null } } },
    });
    expect(activities(data)[0]).toMatchObject({
      spell: { properties: [] },
    });
  });

  it("copies dnd5e's potion for a gift, its effects linked and one use", async () => {
    // Arrange
    const world = fakeWorld();
    world.documents.set(HEROISM, heroismPotion());

    // Act
    const data = (await charmItemData("heroism", null, {
      port: world.port,
      picks: {},
    })) as Data;

    // Assert
    expect(data).toMatchObject({
      type: "feat",
      name: `${M}.rests.charm.heroism.name`,
      system: { uses: { max: "1" } },
      effects: [{ _id: "bless1", transfer: false }],
    });
    expect(activities(data)[0]).toMatchObject({
      type: "heal",
      effects: [{ _id: "bless1" }],
      consumption: { targets: [{ type: "itemUses", value: "1" }] },
    });
  });

  it("makes a charm without activities when dnd5e's potion is gone", async () => {
    const world = fakeWorld();
    const data = (await charmItemData("vitality", null, {
      port: world.port,
      picks: {},
    })) as Data;
    expect(activities(data)).toEqual([]);
    expect(world.notices).toEqual([
      { level: "warn", message: `${M}.rests.potionMissing` },
    ]);
  });
});

describe("charmItemData, the GM's pick", () => {
  it("copies the picked item, marked, with one use when it has none", async () => {
    // Arrange
    const world = fakeWorld();
    const picked = new FakeItem({
      _id: "pick1",
      name: "Fancy Sanctum Charm",
      type: "feat",
      pack: "homebrew.charms",
      system: { uses: { max: "", spent: 0 } },
    });
    world.documents.set(picked.uuid, picked);

    // Act
    const data = (await charmItemData("sanctum", "f2", {
      port: world.port,
      picks: { sanctum: picked.uuid },
    })) as Data;

    // Assert
    expect(data).not.toHaveProperty("_id");
    expect(data).toMatchObject({
      name: "Fancy Sanctum Charm",
      system: { uses: { max: "1", spent: 0 } },
      flags: { [M]: { restItem: { key: "sanctum", facilityId: "f2" } } },
    });
  });

  it("keeps a picked item's own uses", async () => {
    const world = fakeWorld();
    const picked = new FakeItem({
      _id: "pick2",
      type: "feat",
      system: { uses: { max: "2", spent: 0 } },
    });
    world.documents.set(picked.uuid, picked);
    const data = (await charmItemData("darkvision", null, {
      port: world.port,
      picks: { darkvision: picked.uuid },
    })) as Data;
    expect(data).toMatchObject({ system: { uses: { max: "2" } } });
  });

  it("falls back to the built-in charm, with a warning, when the pick is gone", async () => {
    const world = fakeWorld();
    const data = (await charmItemData("sanctuary", "f1", {
      port: world.port,
      picks: { sanctuary: "Item.gone1" },
    })) as Data;
    expect(data).toMatchObject({ name: `${M}.rests.charm.sanctuary.name` });
    expect(world.notices[0]?.message).toContain(`${M}.rests.pickMissing`);
  });
});

describe("held charms and giving", () => {
  it("lists the module's charms still held, not expired ones", async () => {
    // Arrange
    const world = fakeWorld();
    const hero = new FakeActor({ name: "Hero" });
    await giveCharm(hero, "sanctum", "f1", { port: world.port, picks: {} });
    await giveCharm(hero, "observatory", "f2", {
      port: world.port,
      picks: {},
    });
    hero.addItem({ type: "feat", name: "Someone else's charm" });

    // Act
    world.time += 8 * SECONDS_PER_DAY;
    const later = heldCharms(hero, world.time);
    const now = heldCharms(hero, 1000);

    // Assert
    expect(now).toEqual(["sanctum", "observatory"]);
    expect(later).toEqual([]);
    const [first, , third] = hero.items.all;
    expect(first && restItemOf(first)?.kind).toBe("charm");
    expect(third && restItemOf(third)).toBeUndefined();
  });
});

describe("giveCharmOnce", () => {
  const deps = (world: ReturnType<typeof fakeWorld>) => ({
    port: world.port,
    picks: {},
  });

  it("gives a charm the character doesn't hold", async () => {
    // Arrange
    const world = fakeWorld();
    const hero = new FakeActor({ name: "Hero" });

    // Act
    const gift = await giveCharmOnce(hero, "manifestFernia", "z1", deps(world));

    // Assert
    expect(gift.held).toBe(false);
    expect(gift.item?.name).toBe(`${M}.rests.charm.manifestFernia.name`);
    expect(hero.items.all).toHaveLength(1);
  });

  it("gives nothing while that charm is held, and names the one held", async () => {
    // Arrange
    const world = fakeWorld();
    const hero = new FakeActor({ name: "Hero" });
    const first = await giveCharmOnce(hero, "museumKhyber", "m1", deps(world));
    await giveCharmOnce(hero, "manifestFernia", "z1", deps(world));

    // Act
    const again = await giveCharmOnce(hero, "museumKhyber", "m1", deps(world));

    // Assert
    expect(again).toEqual({ held: true, item: first.item });
    expect(hero.items.all).toHaveLength(2);
  });

  it("gives it again once the held one is spent or has ended", async () => {
    // Arrange
    const world = fakeWorld();
    const hero = new FakeActor({ name: "Hero" });
    const first = await giveCharmOnce(
      hero,
      "manifestDaanvi",
      "z1",
      deps(world),
    );
    await giveCharmOnce(hero, "museumArgonnessen", "m1", deps(world));
    await first.item?.update({ system: { uses: { spent: 1 } } });
    world.time += 8 * SECONDS_PER_DAY;

    // Act
    const daanvi = await giveCharmOnce(
      hero,
      "manifestDaanvi",
      "z1",
      deps(world),
    );
    const museum = await giveCharmOnce(
      hero,
      "museumArgonnessen",
      "m1",
      deps(world),
    );

    // Assert
    expect(daanvi.held).toBe(false);
    expect(museum.held).toBe(false);
    expect(heldCharms(hero, world.time)).toEqual([
      "manifestDaanvi",
      "museumArgonnessen",
    ]);
  });
});

describe("Theater dice", () => {
  it("rolls its die as a one-use utility activity", () => {
    const world = fakeWorld();
    const data = theaterDieData(8, world.port) as Data;
    expect(data).toMatchObject({
      type: "feat",
      name: `${M}.rests.theaterDie.name {"faces":"8"}`,
      system: { uses: { max: "1", spent: 0 } },
      flags: { [M]: { restItem: { kind: "theaterDie", faces: 8 } } },
    });
    expect(activities(data)[0]).toMatchObject({
      type: "utility",
      roll: { formula: "1d8" },
      consumption: { targets: [{ type: "itemUses", value: "1" }] },
    });
  });

  it("replaces a die the character still has", async () => {
    const world = fakeWorld();
    const hero = new FakeActor({ name: "Hero" });
    await giveTheaterDie(hero, 6, world.port);
    await giveTheaterDie(hero, 10, world.port);
    expect(hero.items.all.map((i) => restItemOf(i))).toEqual([
      { kind: "theaterDie", faces: 10 },
    ]);
  });
});
