import { describe, expect, it } from "vitest";
import {
  MAX_REDRAWS,
  afterRedraw,
  aidDice,
  attackDice,
  eventForResult,
  eventForRoll,
  guestFor,
  requestForAid,
  resolveAttack,
  treasureFor,
  type AttackDefences,
  isEventKind,
  takesEffect,
} from "../../src/domain/events.ts";

describe("eventForRoll", () => {
  it.each([
    [1, "all-is-well"],
    [50, "all-is-well"],
    [51, "attack"],
    [58, "criminal-hireling"],
    [59, "extraordinary-opportunity"],
    [72, "friendly-visitors"],
    [76, "guest"],
    [79, "lost-hirelings"],
    [83, "magical-discovery"],
    [91, "refugees"],
    [98, "request-for-aid"],
    [100, "treasure"],
  ] as const)("reads %i as %s", (roll, kind) => {
    expect(eventForRoll(roll)).toBe(kind);
  });

  it("refuses a roll outside 1 to 100", () => {
    expect(() => eventForRoll(0)).toThrow(RangeError);
    expect(() => eventForRoll(101)).toThrow(RangeError);
  });
});

describe("eventForResult", () => {
  it("knows the DMG module's result ids", () => {
    expect(eventForResult("RbfXBaEb7ttisG9J")).toBe("attack");
    expect(eventForResult("cortaVJmhSc3EiHv")).toBe("treasure");
  });

  it("falls back to the roll for an unknown id", () => {
    expect(eventForResult("someOtherTable01", 64)).toBe("friendly-visitors");
    expect(eventForResult("someOtherTable01")).toBeUndefined();
  });
});

const NO_DEFENCES: AttackDefences = {
  armoryStocked: false,
  wallsComplete: false,
  diceReduction: 0,
  guestMonster: false,
};

describe("attackDice", () => {
  it("rolls 6d6 by default", () => {
    expect(attackDice(NO_DEFENCES)).toEqual({ count: 6, faces: 6 });
  });

  it("rolls d8s with a stocked Armory and two fewer dice behind full walls", () => {
    expect(
      attackDice({ ...NO_DEFENCES, armoryStocked: true, wallsComplete: true }),
    ).toEqual({ count: 4, faces: 8 });
  });

  it("takes off a die for each reduction, never below none", () => {
    expect(attackDice({ ...NO_DEFENCES, diceReduction: 2 }).count).toBe(4);
    expect(
      attackDice({ ...NO_DEFENCES, wallsComplete: true, diceReduction: 9 })
        .count,
    ).toBe(0);
  });

  it("starts from 3d6 for a haunted bastion", () => {
    expect(attackDice({ ...NO_DEFENCES, baseDice: 3 }).count).toBe(3);
  });
});

describe("resolveAttack", () => {
  it("kills a defender for each 1", () => {
    expect(resolveAttack(NO_DEFENCES, [1, 1, 4, 6, 2, 1], 10)).toEqual({
      deaths: 3,
      facilityShutDown: false,
      armoryExpended: false,
      guestMonsterLeaves: false,
    });
  });

  it("can't kill more defenders than there are, and then a facility shuts down", () => {
    expect(resolveAttack(NO_DEFENCES, [1, 1, 1], 2)).toMatchObject({
      deaths: 2,
      facilityShutDown: true,
    });
  });

  it("shuts a facility down when there were no defenders", () => {
    expect(resolveAttack(NO_DEFENCES, [3, 4], 0)).toMatchObject({
      deaths: 0,
      facilityShutDown: true,
    });
  });

  it("uses up the Armory's stock however the attack went", () => {
    expect(
      resolveAttack({ ...NO_DEFENCES, armoryStocked: true }, [5], 3)
        .armoryExpended,
    ).toBe(true);
  });

  it("loses nobody while a friendly monster guards, which then leaves", () => {
    expect(
      resolveAttack({ ...NO_DEFENCES, guestMonster: true }, [1, 1], 0),
    ).toEqual({
      deaths: 0,
      facilityShutDown: false,
      armoryExpended: false,
      guestMonsterLeaves: true,
    });
  });
});

describe("requestForAid", () => {
  it("pays the full reward when the defenders' dice reach 10", () => {
    expect(requestForAid([6, 4], 3)).toEqual({
      rewardGp: 300,
      defenderKilled: false,
    });
  });

  it("halves the reward and loses a defender below 10", () => {
    expect(requestForAid([6, 3], 3)).toEqual({
      rewardGp: 150,
      defenderKilled: true,
    });
  });

  it("refuses to send nobody", () => {
    expect(() => requestForAid([], 3)).toThrow("Send at least one defender");
  });
});

describe("guestFor", () => {
  it.each([
    [1, "renowned"],
    [2, "sanctuary"],
    [3, "mercenary"],
    [4, "monster"],
  ] as const)("reads %i as %s", (roll, guest) => {
    expect(guestFor(roll)).toBe(guest);
  });
});

describe("treasureFor", () => {
  it.each([
    [1, { kind: "art", valueGp: 25 }],
    [41, { kind: "art", valueGp: 250 }],
    [64, { kind: "art", valueGp: 750 }],
    [75, { kind: "art", valueGp: 2500 }],
    [76, { kind: "magic", rarity: "common" }],
    [91, { kind: "magic", rarity: "uncommon" }],
    [100, { kind: "magic", rarity: "rare" }],
  ] as const)("reads %i", (roll, treasure) => {
    expect(treasureFor(roll)).toEqual(treasure);
  });
});

describe("isEventKind", () => {
  it("knows the DMG's events and nothing else", () => {
    expect(isEventKind("treasure")).toBe(true);
    expect(isEventKind("all-is-well")).toBe(true);
    expect(isEventKind("dragon")).toBe(false);
    expect(isEventKind(7)).toBe(false);
  });
});

describe("aidDice", () => {
  it("rolls a d6 for each defender sent", () => {
    expect(aidDice(3, false)).toEqual({ count: 3, faces: 6 });
  });

  it("rolls d8s instead with a stocked Armory", () => {
    expect(aidDice(2, true)).toEqual({ count: 2, faces: 8 });
  });

  it("refuses to send nobody", () => {
    expect(() => aidDice(0, false)).toThrow("Send at least one defender");
  });
});

describe("afterRedraw", () => {
  it("keeps any event but Extraordinary Opportunity", () => {
    expect(afterRedraw("attack", 1)).toBe("attack");
    expect(afterRedraw("treasure", 1)).toBe("treasure");
  });

  it("asks for another draw when Extraordinary Opportunity comes up again", () => {
    expect(afterRedraw("extraordinary-opportunity", 1)).toBeUndefined();
  });

  it(`gives up after ${String(MAX_REDRAWS)} draws: all is well`, () => {
    expect(afterRedraw("extraordinary-opportunity", MAX_REDRAWS)).toBe(
      "all-is-well",
    );
  });
});

describe("takesEffect", () => {
  it.each([
    ["attack", true],
    ["lost-hirelings", true],
    ["friendly-visitors", true],
    ["refugees", true],
    ["guest", true],
    ["treasure", true],
    ["all-is-well", false],
    ["extraordinary-opportunity", false],
    ["magical-discovery", false],
    ["request-for-aid", false],
    ["criminal-hireling", false],
  ] as const)("%s changes the bastion on its own: %s", (kind, takes) => {
    expect(takesEffect(kind)).toBe(takes);
  });
});
