import { describe, expect, it } from "vitest";
import {
  checkCreature,
  creaturePrice,
  crLabel,
  creatureSpace,
  defendsInAttack,
  MENAGERIE_SPACE,
  spaceLeft,
  spaceUsed,
} from "../../src/domain/menagerie.ts";

describe("creaturePrice", () => {
  it("prices by challenge rating, as the DMG's rule", () => {
    expect(creaturePrice(0)).toBe(50);
    expect(creaturePrice(0.125)).toBe(50);
    expect(creaturePrice(0.25)).toBe(250);
    expect(creaturePrice(0.5)).toBe(500);
    expect(creaturePrice(1)).toBe(1000);
    expect(creaturePrice(2)).toBe(2000);
    expect(creaturePrice(3)).toBe(3500);
  });

  it("has no price above CR 3 or for a broken rating", () => {
    expect(creaturePrice(4)).toBeUndefined();
    expect(creaturePrice(-1)).toBeUndefined();
    expect(creaturePrice(Number.NaN)).toBeUndefined();
    expect(creaturePrice("1")).toBeUndefined();
    expect(creaturePrice(null)).toBeUndefined();
  });
});

describe("crLabel", () => {
  it("writes fractions the way players read them", () => {
    expect(crLabel(0.125)).toBe("1/8");
    expect(crLabel(0.5)).toBe("1/2");
    expect(crLabel(3)).toBe("3");
  });
});

describe("creatureSpace", () => {
  it("gives a Large creature a whole slot and smaller ones a quarter", () => {
    expect(creatureSpace("lg")).toBe(4);
    expect(creatureSpace("med")).toBe(1);
    expect(creatureSpace("sm")).toBe(1);
    expect(creatureSpace("tiny")).toBe(1);
  });

  it("has no space for Huge or larger, or an unknown size", () => {
    expect(creatureSpace("huge")).toBeUndefined();
    expect(creatureSpace("grg")).toBeUndefined();
    expect(creatureSpace(undefined)).toBeUndefined();
  });
});

describe("spaceUsed and spaceLeft", () => {
  it("adds up the creatures, counting an unknown size as Large", () => {
    expect(spaceUsed(["lg", "med", "sm"])).toBe(6);
    expect(spaceUsed(["lg", undefined])).toBe(8);
    expect(spaceLeft(["lg", "med"])).toBe(MENAGERIE_SPACE - 5);
  });

  it("never reports less than nothing left", () => {
    expect(spaceLeft(["lg", "lg", "lg", "lg", "lg"])).toBe(0);
  });
});

describe("checkCreature", () => {
  it("accepts a creature that fits", () => {
    expect(
      checkCreature({ cr: 1, size: "lg" }, ["lg", "lg", "lg"]),
    ).toBeUndefined();
    expect(
      checkCreature({ cr: 0, size: "sm" }, [
        "lg",
        "lg",
        "lg",
        "med",
        "med",
        "med",
      ]),
    ).toBeUndefined();
  });

  it("refuses too strong, too big, or no space left", () => {
    expect(checkCreature({ cr: 5, size: "med" }, [])).toBe("cr");
    expect(checkCreature({ cr: 1, size: "huge" }, [])).toBe("size");
    expect(
      checkCreature({ cr: 1, size: "lg" }, ["lg", "lg", "lg", "med"]),
    ).toBe("space");
  });
});

describe("defendsInAttack", () => {
  const owner = "Actor.character000001";
  const resting = {
    role: "creature",
    ownerUuid: owner,
    defends: false,
  };

  it("leaves out the owner's creature that doesn't defend", () => {
    expect(defendsInAttack(resting, owner, "menagerie")).toBe(false);
  });

  it("counts a creature unless its flag is exactly false", () => {
    for (const defends of [true, undefined, null, "false", 0])
      expect(defendsInAttack({ ...resting, defends }, owner, "menagerie")).toBe(
        true,
      );
  });

  it("ignores the flag anywhere else or on anyone else", () => {
    expect(defendsInAttack(resting, owner, "barrack")).toBe(true);
    expect(
      defendsInAttack({ ...resting, role: "defender" }, owner, "menagerie"),
    ).toBe(true);
    expect(
      defendsInAttack({ ...resting, role: undefined }, owner, "menagerie"),
    ).toBe(true);
    expect(
      defendsInAttack(
        { ...resting, ownerUuid: "Actor.character000002" },
        owner,
        "menagerie",
      ),
    ).toBe(true);
    expect(
      defendsInAttack({ ...resting, ownerUuid: undefined }, owner, "menagerie"),
    ).toBe(true);
  });
});
