import { describe, expect, it, vi } from "vitest";
import { drinkBenefit, trainingBenefit } from "../../src/domain/benefits.ts";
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
