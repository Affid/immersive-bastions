import { describe, expect, it } from "vitest";
import {
  checkCreature,
  creatureCost,
  creatureRoom,
  defendsInAttack,
  GROVE,
  MENAGERIE,
  spaceLeft,
} from "../../src/domain/menagerie.ts";
import { choosesRecruit, readRecruitChoice } from "../../src/domain/recruit.ts";

/** The Emerald Enclave Grove (Heroes of Faerûn), docs/PLAN.md 8.13. */

const grove = creatureRoom(GROVE);

describe("the Emerald Enclave Grove's creatures", () => {
  it("is a creature room of its own, and the Menagerie stays one", () => {
    expect(grove).toBeDefined();
    expect(creatureRoom(MENAGERIE)).toBeDefined();
    expect(creatureRoom("barrack")).toBeUndefined();
  });

  it("houses one Huge creature or two Large ones", () => {
    expect(
      checkCreature({ cr: 9, size: "huge", type: "plant" }, [], grove),
    ).toBe(undefined);
    expect(spaceLeft(["huge"], grove)).toBe(0);
    expect(spaceLeft(["lg"], grove)).toBe(spaceLeft([], grove) / 2);
    expect(
      checkCreature({ cr: 5, size: "lg", type: "celestial" }, ["lg"], grove),
    ).toBeUndefined();
    expect(
      checkCreature({ cr: 2, size: "huge", type: "plant" }, ["lg"], grove),
    ).toBe("space");
  });

  it("fits four Small or Medium creatures, or eight Tiny, in a Large one's place", () => {
    const fourMedium = ["med", "sm", "med", "med"];
    expect(spaceLeft(["lg", ...fourMedium], grove)).toBe(0);
    const eightTiny = Array.from({ length: 8 }, () => "tiny");
    expect(spaceLeft(["lg", ...eightTiny], grove)).toBe(0);
  });

  it("takes creatures up to challenge rating 9, the Treant's", () => {
    expect(
      checkCreature({ cr: 9, size: "huge", type: "plant" }, [], grove),
    ).toBe(undefined);
    expect(checkCreature({ cr: 10, size: "lg", type: "fey" }, [], grove)).toBe(
      "cr",
    );
    expect(checkCreature({ cr: "9", size: "lg", type: "fey" }, [], grove)).toBe(
      "cr",
    );
  });

  it("takes only Plants, Fey and Celestials", () => {
    expect(
      checkCreature({ cr: 0.25, size: "med", type: "beast" }, [], grove),
    ).toBe("type");
    expect(
      checkCreature({ cr: 0.25, size: "med", type: "fey" }, [], grove),
    ).toBeUndefined();
    expect(
      checkCreature({ cr: 2, size: "grg", type: "plant" }, [], grove),
    ).toBe("size");
  });

  it("costs nothing, where the Menagerie prices by challenge rating", () => {
    expect(creatureCost(5, grove)).toBe(0);
    expect(creatureCost(1, creatureRoom(MENAGERIE))).toBe(1000);
    expect(creatureCost(5, creatureRoom(MENAGERIE))).toBeUndefined();
  });

  it("keeps the Menagerie's own limits", () => {
    const menagerie = creatureRoom(MENAGERIE);
    expect(
      checkCreature({ cr: 5, size: "lg", type: "beast" }, [], menagerie),
    ).toBe("cr");
    expect(
      checkCreature({ cr: 1, size: "huge", type: "beast" }, [], menagerie),
    ).toBe("size");
  });

  it("counts its creatures as defenders unless the owner takes one off", () => {
    const staff = { role: "creature", ownerUuid: "Actor.hero", defends: false };
    expect(defendsInAttack(staff, "Actor.hero", GROVE)).toBe(false);
    expect(
      defendsInAttack({ ...staff, defends: true }, "Actor.hero", GROVE),
    ).toBe(true);
  });

  it("is chosen before its recruit order is issued", () => {
    expect(choosesRecruit(GROVE, "recruit")).toBe(true);
  });

  it("keeps a chosen Huge creature of a high challenge rating", () => {
    const choice = readRecruitChoice({
      kind: "creature",
      sourceUuid: "Compendium.dnd5e.actors24.Actor.treant",
      name: "Treant",
      size: "huge",
      cr: 9,
    });
    expect(choice).toEqual({
      kind: "creature",
      sourceUuid: "Compendium.dnd5e.actors24.Actor.treant",
      name: "Treant",
      size: "huge",
      cr: 9,
    });
  });
});
