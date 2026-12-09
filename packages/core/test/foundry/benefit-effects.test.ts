import { describe, expect, it, vi } from "vitest";
import en from "../../lang/en.json";
import {
  drinkBenefit,
  roomBenefit,
  trainingBenefit,
} from "../../src/domain/benefits.ts";
import {
  AMETHYST_DEN,
  ZHENTARIM_STATION,
} from "../../src/domain/faerun-rooms.ts";
import {
  applyBenefit,
  effectData,
  type EffectTarget,
} from "../../src/foundry/benefit-effects.ts";

const M = "immersive-bastions";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

function target(slots: readonly string[] = []) {
  const effects = slots.map((slot, i) => ({
    id: `e${String(i)}`,
    getFlag: (scope: string, key: string) =>
      scope === M && key === "benefit" ? { slot, bastionId: "b1" } : undefined,
  }));
  const actor: EffectTarget & {
    created: object[];
    deleted: string[];
  } = {
    uuid: "Actor.friend",
    name: "Friend <b>",
    effects,
    created: [],
    deleted: [],
    createEmbeddedDocuments: vi.fn(
      (_type: "ActiveEffect", data: readonly object[]) => {
        actor.created.push(...data);
        return Promise.resolve([]);
      },
    ),
    deleteEmbeddedDocuments: vi.fn(
      (_type: "ActiveEffect", ids: readonly string[]) => {
        actor.deleted.push(...ids);
        return Promise.resolve([]);
      },
    ),
  };
  return actor;
}

const source = { facilityUuid: "Actor.hero.Item.pub", bastionId: "b1" };

describe("effectData", () => {
  it("names and describes the benefit, times it, and marks it as the module's", () => {
    // Act
    const data = effectData(
      drinkBenefit("spider", { darkvision: 0 }),
      source,
      l,
    );

    // Assert
    expect(data).toMatchObject({
      name: "immersive-bastions.benefits.name.drink.spider",
      type: "base",
      origin: "Actor.hero.Item.pub",
      duration: { value: 24, units: "hours" },
      transfer: false,
      disabled: false,
      system: {
        changes: [
          {
            key: "system.attributes.movement.speeds.climb",
            type: "upgrade",
            value: "@attributes.movement.speed",
          },
        ],
      },
      flags: { [M]: { benefit: { slot: "drink.spider", bastionId: "b1" } } },
    });
    expect(data.img).toContain("drinks");
    expect(data.description).toContain("benefits.text.drink.spider");
  });

  it("names a room's benefit by the room's kind, with the room's own icon", () => {
    // Act
    const data = effectData(roomBenefit(AMETHYST_DEN), source, l);

    // Assert
    expect(data).toMatchObject({
      name: "immersive-bastions.benefits.name.room.amethyst-dragon-den",
      duration: { value: 7, units: "days" },
      system: {
        changes: [
          { key: "system.traits.dr.value", type: "add", value: "psychic" },
        ],
      },
      flags: {
        [M]: { benefit: { slot: "room.amethyst-dragon-den", bastionId: "b1" } },
      },
    });
    expect(data.img).toContain("shield-hex-purple");
    expect(data.description).toContain(
      "benefits.text.room.amethyst-dragon-den",
    );
  });

  it("gives a benefit with no fixed end no duration, so it lasts until deleted", () => {
    // Act
    const data = effectData(roomBenefit(ZHENTARIM_STATION), source, l);

    // Assert
    expect(data).not.toHaveProperty("duration");
    expect(data.name).toBe(
      "immersive-bastions.benefits.name.room.zhentarim-travel-station",
    );
    expect(data.img).toContain("compass");
  });

  it("finds each room benefit's name and text in the language file", () => {
    const { name, text } = en["immersive-bastions"].benefits;
    for (const room of [AMETHYST_DEN, ZHENTARIM_STATION]) {
      expect(Object.hasOwn(name.room, room)).toBe(true);
      expect(Object.hasOwn(text.room, room)).toBe(true);
    }
    expect(text.room[ZHENTARIM_STATION]).toContain("foraging and navigating");
  });

  it("names the trainee's skill or weapon", () => {
    const data = effectData(
      trainingBenefit("skills", { skill: "ste" }, false),
      source,
      l,
      "Stealth",
    );
    expect(data.name).toBe(
      'immersive-bastions.benefits.name.training.skills{"detail":"Stealth"}',
    );
  });
});

describe("applyBenefit", () => {
  it("replaces an earlier benefit of the same slot and keeps the others", async () => {
    // Arrange
    const actor = target(["drink.spider", "training", "drink.positive"]);

    // Act
    await applyBenefit(
      actor,
      drinkBenefit("spider", { darkvision: 0 }),
      source,
      l,
    );

    // Assert
    expect(actor.deleted).toEqual(["e0"]);
    expect(actor.created).toHaveLength(1);
  });

  it("replaces only an older Den training with a new one", async () => {
    // Arrange
    const actor = target([
      "room.zhentarim-travel-station",
      "room.amethyst-dragon-den",
      "training",
    ]);

    // Act
    await applyBenefit(actor, roomBenefit(AMETHYST_DEN), source, l);

    // Assert
    expect(actor.deleted).toEqual(["e1"]);
    expect(actor.created).toHaveLength(1);
  });

  it("deletes nothing when no earlier benefit holds the slot", async () => {
    const actor = target(["training"]);
    await applyBenefit(
      actor,
      drinkBenefit("burden", { darkvision: 0 }),
      source,
      l,
    );
    expect(actor.deleted).toEqual([]);
    expect(actor.created).toHaveLength(1);
  });
});
