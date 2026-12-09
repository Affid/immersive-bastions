import { describe, expect, it } from "vitest";
import {
  charmItemsView,
  readCharmFields,
} from "../../src/foundry/charm-items-fields.ts";
import { FakeItem, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

function pickable(world: ReturnType<typeof fakeWorld>, data = {}): FakeItem {
  const item = new FakeItem({
    type: "feat",
    name: "Homebrew Charm",
    pack: "homebrew.charms",
    ...data,
  });
  world.documents.set(item.uuid, item);
  return item;
}

describe("readCharmFields", () => {
  it("reads the picked items and leaves empty rows built in", async () => {
    // Arrange
    const world = fakeWorld();
    const item = pickable(world);

    // Act
    const read = await readCharmFields(
      [
        { name: "sanctum", value: ` ${item.uuid} ` },
        { name: "heroism", value: "" },
        { name: "unknown", value: item.uuid },
        { name: "manifestSyrania", value: item.uuid },
      ],
      world.port,
    );

    // Assert
    expect(read).toEqual({
      picks: { sanctum: item.uuid, manifestSyrania: item.uuid },
      invalid: [],
      warnings: [],
    });
  });

  it("marks a row that isn't an item uuid or names nothing", async () => {
    const world = fakeWorld();
    const read = await readCharmFields(
      [
        { name: "sanctum", value: "Actor.abc" },
        { name: "heroism", value: "Item.gone1" },
      ],
      world.port,
    );
    expect(read.invalid).toEqual(["sanctum", "heroism"]);
  });

  it("marks a document that isn't an item", async () => {
    const world = fakeWorld();
    world.documents.set("Item.odd1", { name: "Odd" });
    const read = await readCharmFields(
      [{ name: "vitality", value: "Item.odd1" }],
      world.port,
    );
    expect(read.invalid).toEqual(["vitality"]);
  });

  it("warns about a cast whose spell can't be found", async () => {
    // Arrange
    const world = fakeWorld();
    const item = pickable(world, {
      name: "Old Charm",
      system: {
        activities: {
          a1: {
            type: "cast",
            spell: { uuid: "Compendium.dnd-players-handbook.spells.Item.x" },
          },
          a2: {
            type: "cast",
            spell: { uuid: "Compendium.dnd5e.spells24.Item.y" },
          },
          a3: { type: "heal" },
        },
      },
    });
    world.documents.set("Compendium.dnd5e.spells24.Item.y", { name: "Y" });

    // Act
    const read = await readCharmFields(
      [{ name: "arcaneStudy", value: item.uuid }],
      world.port,
    );

    // Assert
    expect(read.invalid).toEqual([]);
    expect(read.warnings).toEqual([
      `${M}.charmItems.spellMissing {"item":"Old Charm","charm":"${M}.rests.charm.arcaneStudy.name"}`,
    ]);
  });
});

describe("charmItemsView", () => {
  it("shows each charm with its saved item's name, or built in", async () => {
    // Arrange
    const world = fakeWorld();
    const item = pickable(world, { name: "Shiny <b>" });

    // Act
    const view = await charmItemsView(
      { sanctum: item.uuid, heroism: "Item.gone2" },
      undefined,
      [],
      world.port,
    );

    // Assert
    expect(view.rows).toHaveLength(24);
    expect(view.rows.find((r) => r.key === "museumKhyber")).toMatchObject({
      label: `${M}.rests.charm.museumKhyber.name`,
      state: "own",
    });
    expect(view.rows.find((r) => r.key === "sanctum")).toEqual({
      key: "sanctum",
      label: `${M}.rests.charm.sanctum.name`,
      value: item.uuid,
      current: "Shiny <b>",
      state: "item",
      invalid: false,
    });
    expect(view.rows.find((r) => r.key === "heroism")).toMatchObject({
      current: `${M}.charmItems.missing`,
      state: "missing",
    });
    expect(view.rows.find((r) => r.key === "vitality")).toMatchObject({
      current: `${M}.charmItems.builtIn`,
      state: "own",
    });
  });

  it("gives a saved item's picture", async () => {
    // Arrange
    const world = fakeWorld();
    const item = Object.assign(pickable(world, { name: "Shiny" }), {
      img: "icons/shiny.webp",
    });

    // Act
    const view = await charmItemsView(
      { sanctum: item.uuid },
      undefined,
      [],
      world.port,
    );

    // Assert
    expect(view.rows.find((r) => r.key === "sanctum")?.img).toBe(
      "icons/shiny.webp",
    );
  });

  it("keeps what the GM typed and marks invalid rows", async () => {
    const world = fakeWorld();
    const view = await charmItemsView(
      {},
      { sanctum: "oops" },
      ["sanctum"],
      world.port,
    );
    expect(view.rows.find((r) => r.key === "sanctum")).toMatchObject({
      value: "oops",
      invalid: true,
    });
  });
});
