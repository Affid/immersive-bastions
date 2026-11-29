import { describe, expect, it } from "vitest";
import { FakeItem } from "../fakes.ts";
import {
  GM,
  M,
  answer,
  answerFixture,
  choicesOf,
  lastCard,
  openChoice,
  said,
  type AnswerCtx,
  type FixtureOptions,
} from "./event-answer-fixture.ts";

function compendiumItem(
  ctx: AnswerCtx,
  data: Record<string, unknown>,
  pack = "dnd5e.equipment24",
): FakeItem {
  const item = new FakeItem({ ...data, pack });
  ctx.world.documents.set(item.uuid, item);
  return item;
}

const potionData = (rarity = "uncommon") => ({
  name: "Potion of Growth",
  type: "consumable",
  system: { type: { value: "potion" }, rarity, quantity: 1 },
});

const spellData = (level: number) => ({
  name: "Misty Step",
  type: "spell",
  system: { level },
});

async function withDiscovery(options: FixtureOptions = {}) {
  const ctx = await answerFixture(options);
  await openChoice(ctx.bastion, { id: "d", kind: "discovery", turn: 1 });
  return ctx;
}

const general = (ctx: AnswerCtx) =>
  ctx.bastion.items.find((i) => i.getFlag(M, "general") === true);

describe("picking a Magical Discovery", () => {
  it("puts an Uncommon potion into the bastion's general storage", async () => {
    // Arrange
    const ctx = await withDiscovery();
    const potion = compendiumItem(ctx, potionData());

    // Act
    const reply = await answer(ctx, "d", {
      how: "potion",
      itemUuid: potion.uuid,
    });

    // Assert
    expect(reply).toEqual(said("found"));
    const stored = ctx.bastion.items.find((i) => i.name === "Potion of Growth");
    expect(stored?.system).toMatchObject({ container: general(ctx)?.id });
    expect(choicesOf(ctx.bastion)).toEqual({});
    expect(lastCard(ctx.world).content).toContain(
      `${M}.events.discovery.found`,
    );
  });

  it("refuses a potion that isn't Uncommon", async () => {
    // Arrange
    const ctx = await withDiscovery();
    const potion = compendiumItem(ctx, potionData("rare"));

    // Act / Assert
    expect(
      await answer(ctx, "d", { how: "potion", itemUuid: potion.uuid }),
    ).toEqual(said("not-potion"));
    expect(Object.keys(choicesOf(ctx.bastion))).toEqual(["d"]);
  });

  it("refuses an item from a pack the owner can change, but not a GM", async () => {
    // Arrange
    const ctx = await withDiscovery({ reach: "own" });
    const potion = compendiumItem(ctx, potionData(), "world.homebrew");

    // Act
    const player = await answer(ctx, "d", {
      how: "potion",
      itemUuid: potion.uuid,
    });
    const gm = await answer(
      ctx,
      "d",
      { how: "potion", itemUuid: potion.uuid },
      GM,
    );

    // Assert
    expect(player).toEqual(said("source"));
    expect(gm).toEqual(said("found"));
  });

  it("refuses a uuid that leads nowhere", async () => {
    const ctx = await withDiscovery();

    expect(
      await answer(ctx, "d", {
        how: "potion",
        itemUuid: "Compendium.dnd5e.equipment24.Item.nothing",
      }),
    ).toEqual(said("not-potion"));
  });

  it("makes a spell scroll from a level 2 spell with dnd5e's scroll maker", async () => {
    // Arrange
    const ctx = await withDiscovery();
    const spell = compendiumItem(ctx, spellData(2), "dnd5e.spells24");

    // Act
    const reply = await answer(ctx, "d", {
      how: "scroll",
      spellUuid: spell.uuid,
    });

    // Assert
    expect(reply).toEqual(said("found"));
    expect(ctx.makeScroll).toHaveBeenCalledWith(spell);
    const scroll = ctx.bastion.items.find(
      (i) => i.name === "Spell Scroll: Misty Step",
    );
    expect(scroll?.system).toMatchObject({ container: general(ctx)?.id });
    expect(choicesOf(ctx.bastion)).toEqual({});
  });

  it("refuses a spell whose scroll isn't Uncommon", async () => {
    // Arrange
    const ctx = await withDiscovery();
    const spell = compendiumItem(ctx, spellData(1), "dnd5e.spells24");

    // Act / Assert
    expect(
      await answer(ctx, "d", { how: "scroll", spellUuid: spell.uuid }),
    ).toEqual(said("not-scroll"));
    expect(ctx.makeScroll).not.toHaveBeenCalled();
  });

  it("keeps the choice open when dnd5e makes no scroll", async () => {
    // Arrange
    const ctx = await withDiscovery();
    const spell = compendiumItem(ctx, spellData(3), "dnd5e.spells24");
    ctx.makeScroll.mockResolvedValueOnce(undefined as never);

    // Act / Assert
    expect(
      await answer(ctx, "d", { how: "scroll", spellUuid: spell.uuid }),
    ).toEqual(said("no-scroll"));
    expect(Object.keys(choicesOf(ctx.bastion))).toEqual(["d"]);
  });
});
