import { describe, expect, it } from "vitest";
import en from "../../lang/en.json";
import { CHARM_KEYS, CHARM_SPECS } from "../../src/domain/charms.ts";
import { SECONDS_PER_DAY } from "../../src/domain/time.ts";
import { CHARM_ICONS, useEffectsOf } from "../../src/foundry/charm-build.ts";
import { charmItemData } from "../../src/foundry/rest-items.ts";
import { FakeItem, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const LANGUAGES = "system.traits.languages.value";

type Data = Record<string, unknown>;

const activities = (data: Data): Data[] =>
  Object.values((data.system as { activities: Data }).activities) as Data[];

async function built(key: (typeof CHARM_KEYS)[number]): Promise<Data> {
  const world = fakeWorld();
  return (await charmItemData(key, "room1", {
    port: world.port,
    picks: {},
  })) as Data;
}

describe("the module's own charms of the new kinds", () => {
  it("casts at a set level with no components, and teaches a language while held", async () => {
    // Act
    const data = await built("museumArgonnessen");

    // Assert
    expect(data).toMatchObject({
      name: `${M}.rests.charm.museumArgonnessen.name`,
      type: "feat",
      img: CHARM_ICONS.museumArgonnessen,
      system: { uses: { max: "1", spent: 0 } },
      effects: [
        {
          name: `${M}.rests.charm.museumArgonnessen.name`,
          type: "base",
          transfer: true,
          disabled: false,
          system: {
            changes: [{ key: LANGUAGES, type: "add", value: "draconic" }],
          },
        },
      ],
      flags: {
        [M]: {
          restItem: {
            key: "museumArgonnessen",
            facilityId: "room1",
            expiresAt: 1000 + 7 * SECONDS_PER_DAY,
          },
        },
      },
    });
    expect(data.effects).toHaveLength(1);
    expect(activities(data)[0]).toMatchObject({
      type: "cast",
      consumption: { spellSlot: false },
      spell: {
        uuid: "Compendium.dnd5e.spells24.Item.phbsplDragonsBre",
        level: 4,
        properties: ["vocal", "somatic", "material"],
      },
    });
  });

  it("keeps a facility charm's cast at the spell's own level", async () => {
    const data = await built("sanctum");
    expect(activities(data)[0]?.spell).not.toHaveProperty("level");
    expect(data.effects).toEqual([]);
  });

  it("spends a description-only charm's one use, with no effect", async () => {
    // Act
    const fernia = await built("manifestFernia");
    const dhakaan = await built("museumDhakaan");

    // Assert
    expect(fernia).toMatchObject({
      name: `${M}.rests.charm.manifestFernia.name`,
      system: { uses: { max: "1" } },
      effects: [],
      flags: { [M]: { restItem: { expiresAt: null } } },
    });
    expect(activities(fernia)).toEqual([
      expect.objectContaining({
        type: "utility",
        activation: { type: "special" },
        consumption: { targets: [{ type: "itemUses", value: "1" }] },
      }),
    ]);
    expect(activities(dhakaan)[0]).toMatchObject({
      type: "utility",
      activation: { type: "bonus" },
    });
    expect(dhakaan.effects).toEqual([
      expect.objectContaining({
        transfer: true,
        system: { changes: [{ key: LANGUAGES, type: "add", value: "goblin" }] },
      }),
    ]);
  });

  it("holds a timed charm's effect for its use, marked, inert while held", async () => {
    // Act
    const data = await built("manifestSyrania");

    // Assert
    expect(activities(data)).toEqual([
      expect.objectContaining({
        type: "utility",
        activation: { type: "bonus" },
        consumption: { targets: [{ type: "itemUses", value: "1" }] },
      }),
    ]);
    expect(activities(data)[0]).not.toHaveProperty("effects");
    expect(data.effects).toEqual([
      {
        name: `${M}.rests.charm.manifestSyrania.use`,
        img: CHARM_ICONS.manifestSyrania,
        type: "base",
        transfer: false,
        disabled: false,
        duration: { value: 1, units: "minutes" },
        system: {
          changes: [
            {
              key: "system.attributes.movement.speeds.fly",
              type: "upgrade",
              value: "@attributes.movement.speed",
            },
          ],
        },
        flags: { [M]: { charmUse: true } },
      },
    ]);
  });

  it("gives Khyber's charm darkvision while held and truesight for its use", async () => {
    const data = await built("museumKhyber");
    expect(data.effects).toEqual([
      expect.objectContaining({
        transfer: true,
        system: {
          changes: [
            {
              key: "system.attributes.senses.ranges.darkvision",
              type: "upgrade",
              value: 120,
            },
          ],
        },
      }),
      expect.objectContaining({
        transfer: false,
        duration: { value: 1, units: "minutes" },
        flags: { [M]: { charmUse: true } },
      }),
    ]);
  });

  it("points every charm at one of Foundry's core icons", () => {
    expect(Object.keys(CHARM_ICONS)).toEqual([...CHARM_KEYS]);
    for (const icon of Object.values(CHARM_ICONS))
      expect(icon).toMatch(/^icons\/[a-z/-]+\.webp$/);
  });
});

describe("useEffectsOf", () => {
  it("copies only the marked effects, fresh for the holder, each naming its charm", () => {
    // Arrange
    const item = new FakeItem({
      type: "feat",
      effects: [
        { _id: "held1", name: "Held", transfer: true },
        {
          _id: "use1",
          name: "Use",
          transfer: false,
          start: { time: 5 },
          _stats: { createdTime: 1 },
          duration: { value: 1, units: "hours" },
          flags: { [M]: { charmUse: true } },
        },
        { _id: "other1", name: "Book's own", transfer: false },
      ],
    });

    // Act
    const copies = useEffectsOf(item);

    // Assert
    expect(copies).toEqual([
      {
        name: "Use",
        transfer: false,
        duration: { value: 1, units: "hours" },
        flags: { [M]: { charmUse: true, charmFrom: item.uuid } },
      },
    ]);
  });

  it("finds none on an item without effects", () => {
    expect(useEffectsOf(new FakeItem({ type: "feat" }))).toEqual([]);
  });
});

describe("the charms' strings", () => {
  it("names and describes every charm, and each timed charm's effect", () => {
    // Arrange
    const charms = en["immersive-bastions"].rests.charm as Readonly<
      Record<string, { name?: string; text?: string; use?: string }>
    >;
    const timed = CHARM_KEYS.filter((k) => CHARM_SPECS[k].kind === "timed");

    // Assert
    for (const key of CHARM_KEYS) {
      expect(charms[key]?.name, key).toBeTruthy();
      expect(charms[key]?.text, key).toBeTruthy();
    }
    expect(timed).toEqual(["manifestSyrania", "museumKhyber", "museumXendrik"]);
    for (const key of timed) expect(charms[key]?.use, key).toBeTruthy();
    expect(charms.manifestFernia?.name).toBe("Manifest Charm (Fernia)");
    expect(charms.museumKhyber?.name).toBe("Museum Charm (Khyber)");
    expect(charms.museumXendrik?.name).toBe("Museum Charm (Xen'drik)");
  });
});
