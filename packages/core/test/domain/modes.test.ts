import { describe, expect, it } from "vitest";
import {
  afterPour,
  bookSlots,
  canChangeDrinks,
  canSaveBooks,
  drinkSlots,
  pourFits,
  readBooks,
  readDrinks,
  readPoured,
  readBeneficiary,
  readTrainer,
  canPickGarden,
  canSaveTools,
  changeGarden,
  gardenSlots,
  readGardenChange,
  readGardenTypes,
  readWorkshopTools,
  toolSlots,
} from "../../src/domain/modes.ts";

describe("readTrainer", () => {
  it("reads the four trainers and nothing else", () => {
    expect(readTrainer("battle")).toBe("battle");
    expect(readTrainer("weapon")).toBe("weapon");
    expect(readTrainer("magic")).toBeUndefined();
    expect(readTrainer("constructor")).toBeUndefined();
    expect(readTrainer(5)).toBeUndefined();
  });
});

describe("slots by size", () => {
  it("gives a Vast Pub two drinks and a Vast Archive three books", () => {
    expect(drinkSlots("roomy")).toBe(1);
    expect(drinkSlots("vast")).toBe(2);
    expect(bookSlots("roomy")).toBe(1);
    expect(bookSlots("vast")).toBe(3);
  });
});

describe("readDrinks", () => {
  it("reads the drinks on tap and the turn they were set", () => {
    expect(readDrinks({ value: ["burden"], turn: 3 }, "roomy")).toEqual({
      value: ["burden"],
      turn: 3,
    });
  });

  it("keeps distinct known drinks, at most the room's slots", () => {
    // Arrange
    const raw = {
      value: ["spider", "spider", "beer", "positive", "sterner"],
      turn: 1,
    };

    // Act / Assert
    expect(readDrinks(raw, "vast")?.value).toEqual(["spider", "positive"]);
    expect(readDrinks(raw, "roomy")?.value).toEqual(["spider"]);
  });

  it("reads nothing from broken data", () => {
    expect(readDrinks(null, "roomy")).toBeUndefined();
    expect(readDrinks({ value: "burden", turn: 1 }, "roomy")).toBeUndefined();
    expect(
      readDrinks({ value: ["burden"], turn: -1 }, "roomy"),
    ).toBeUndefined();
    expect(readDrinks({ value: [], turn: 1 }, "roomy")).toBeUndefined();
  });
});

describe("readBooks", () => {
  it("keeps distinct known books, at most the room's slots", () => {
    expect(
      readBooks(["arcana", "arcana", "cooking", "nature"], "vast"),
    ).toEqual(["arcana", "nature"]);
    expect(readBooks(["history", "nature"], "roomy")).toEqual(["history"]);
    expect(readBooks("arcana", "roomy")).toEqual([]);
  });
});

describe("canChangeDrinks", () => {
  it("lets the owner change them once a turn, the GM any time", () => {
    const set = { value: ["burden" as const], turn: 4 };
    expect(canChangeDrinks(undefined, 4, false)).toBe(true);
    expect(canChangeDrinks(set, 4, false)).toBe(false);
    expect(canChangeDrinks(set, 5, false)).toBe(true);
    expect(canChangeDrinks(set, 4, true)).toBe(true);
  });
});

describe("canSaveBooks", () => {
  it("lets the owner add books while slots are free, never drop one", () => {
    expect(canSaveBooks([], ["arcana"], "roomy", false)).toBe(true);
    expect(canSaveBooks(["arcana"], ["history"], "roomy", false)).toBe(false);
    expect(canSaveBooks(["arcana"], ["arcana", "nature"], "vast", false)).toBe(
      true,
    );
    expect(canSaveBooks(["arcana"], ["nature", "history"], "vast", false)).toBe(
      false,
    );
    expect(canSaveBooks(["arcana"], ["history"], "roomy", true)).toBe(true);
  });

  it("refuses more books than slots, even for the GM", () => {
    expect(canSaveBooks([], ["arcana", "nature"], "roomy", true)).toBe(false);
  });
});

describe("drinks poured in a turn", () => {
  it("allows the room's slots of different drinks a turn, any number of pints", () => {
    // Arrange
    const once = afterPour(undefined, 4, "spider");

    // Act / Assert
    expect(once).toEqual({ turn: 4, drinks: ["spider"] });
    expect(pourFits(once, 4, "spider", 1)).toBe(true);
    expect(pourFits(once, 4, "burden", 1)).toBe(false);
    expect(pourFits(once, 4, "burden", 2)).toBe(true);
    expect(pourFits(once, 5, "burden", 1)).toBe(true);
    expect(afterPour(once, 4, "spider")).toEqual(once);
    expect(afterPour(once, 5, "burden")).toEqual({
      turn: 5,
      drinks: ["burden"],
    });
  });

  it("reads a record with limits", () => {
    expect(readPoured({ turn: 2, drinks: ["spider", "ale"] })).toEqual({
      turn: 2,
      drinks: ["spider"],
    });
    expect(readPoured({ turn: -1, drinks: [] })).toBeUndefined();
    expect(readPoured(null)).toBeUndefined();
  });
});

describe("readBeneficiary", () => {
  it("reads a world actor's uuid only", () => {
    expect(readBeneficiary("Actor.friend1")).toBe("Actor.friend1");
    expect(readBeneficiary("Actor.a.Item.b")).toBeUndefined();
    expect(readBeneficiary("Compendium.x.y.Actor.z")).toBeUndefined();
    expect(readBeneficiary(null)).toBeUndefined();
  });
});

describe("the Workshop's tools", () => {
  it("gives six tools, nine when Vast", () => {
    expect(toolSlots("roomy")).toBe(6);
    expect(toolSlots("vast")).toBe(9);
  });

  it("reads distinct artisan's tools, no more than the slots", () => {
    const raw = ["carpenter", "smith", "carpenter", "mason", 5, "tinker"];
    expect(readWorkshopTools(raw, "roomy")).toEqual([
      "carpenter",
      "mason",
      "tinker",
    ]);
    const many = [
      "carpenter",
      "cobbler",
      "glassblower",
      "jeweler",
      "leatherworker",
      "mason",
      "painter",
    ];
    expect(readWorkshopTools(many, "roomy")).toHaveLength(6);
    expect(readWorkshopTools("carpenter", "roomy")).toEqual([]);
  });

  it("lets the owner only add to the tools while slots are free", () => {
    expect(canSaveTools([], ["carpenter"], "roomy", false)).toBe(true);
    expect(canSaveTools(["carpenter"], ["mason"], "roomy", false)).toBe(false);
    expect(
      canSaveTools(["carpenter"], ["carpenter", "mason"], "roomy", false),
    ).toBe(true);
    const six = [
      "carpenter",
      "cobbler",
      "glassblower",
      "jeweler",
      "leatherworker",
      "mason",
    ] as const;
    expect(canSaveTools(six, [...six], "roomy", false)).toBe(false);
    expect(canSaveTools(six, [...six, "potter"], "vast", false)).toBe(true);
  });

  it("refuses empty, repeated or too many tools, even from a GM", () => {
    expect(canSaveTools([], [], "roomy", true)).toBe(false);
    expect(canSaveTools([], ["mason", "mason"], "roomy", true)).toBe(false);
    const seven = [
      "carpenter",
      "cobbler",
      "glassblower",
      "jeweler",
      "leatherworker",
      "mason",
      "painter",
    ] as const;
    expect(canSaveTools([], [...seven], "roomy", true)).toBe(false);
    expect(canSaveTools(["carpenter"], ["mason"], "roomy", true)).toBe(true);
  });
});

describe("the Garden's types", () => {
  it("gives a Vast Garden two types, which may be the same", () => {
    expect(gardenSlots("roomy")).toBe(1);
    expect(gardenSlots("vast")).toBe(2);
    expect(readGardenTypes(["herb", "herb"], "vast")).toEqual(["herb", "herb"]);
  });

  it("reads known types only, no more than the slots", () => {
    expect(readGardenTypes(["food", "herb"], "roomy")).toEqual(["food"]);
    expect(readGardenTypes(["roses", "poison"], "vast")).toEqual(["poison"]);
    expect(readGardenTypes(undefined, "vast")).toEqual([]);
  });

  it("lets the owner fill empty slots only; a GM changes any", () => {
    expect(canPickGarden([], ["food"], "roomy", false)).toBe(true);
    expect(canPickGarden(["food"], ["herb"], "roomy", false)).toBe(false);
    expect(canPickGarden(["food"], ["food", "herb"], "vast", false)).toBe(true);
    expect(canPickGarden(["food"], ["herb"], "roomy", true)).toBe(true);
    expect(canPickGarden([], [], "roomy", true)).toBe(false);
    expect(canPickGarden([], ["food", "herb"], "roomy", true)).toBe(false);
  });

  it("changes one slot for a Change order", () => {
    expect(changeGarden(["food", "herb"], 1, "poison", "vast")).toEqual([
      "food",
      "poison",
    ]);
    expect(changeGarden(["food"], 0, "decorative", "roomy")).toEqual([
      "decorative",
    ]);
    expect(changeGarden([], 0, "herb", "roomy")).toEqual(["herb"]);
    expect(changeGarden(["food"], 1, "herb", "roomy")).toBeUndefined();
    expect(changeGarden(["food"], 2, "herb", "vast")).toBeUndefined();
  });
});

describe("readGardenChange", () => {
  it("reads a Change order's slot and new type", () => {
    expect(readGardenChange({ slot: 1, type: "poison" })).toEqual({
      slot: 1,
      type: "poison",
    });
  });

  it.each([
    null,
    { slot: 2, type: "food" },
    { slot: -1, type: "food" },
    { slot: 0.5, type: "food" },
    { slot: 0, type: "roses" },
    { type: "food" },
  ])("refuses %j", (raw) => {
    expect(readGardenChange(raw)).toBeUndefined();
  });
});
