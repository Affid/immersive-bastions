import { describe, expect, it } from "vitest";
import { FACILITY_KIT } from "../../src/domain/facility-kit.ts";

/** dnd5e 6.1.2's `CONFIG.DND5E.facilities.types`, read 2026-12-02. */
const DND5E_SPECIAL = [
  "arcaneStudy",
  "armory",
  "barrack",
  "garden",
  "library",
  "sanctuary",
  "smithy",
  "storehouse",
  "workshop",
  "gamingHall",
  "greenhouse",
  "laboratory",
  "sacristy",
  "scriptorium",
  "stable",
  "teleportationCircle",
  "theater",
  "trainingArea",
  "trophyRoom",
  "archive",
  "meditationChamber",
  "menagerie",
  "observatory",
  "pub",
  "reliquary",
  "demiplane",
  "guildhall",
  "sanctum",
  "warRoom",
];
const DND5E_BASIC = [
  "bedroom",
  "diningRoom",
  "parlor",
  "courtyard",
  "kitchen",
  "storage",
];
const ORDERS = ["craft", "empower", "harvest", "recruit", "research", "trade"];

const row = (subtype: string) => {
  const found = FACILITY_KIT.find((r) => r.subtype === subtype);
  if (!found) throw new Error(`No row for ${subtype}`);
  return found;
};

describe("the facility table", () => {
  it("has a row for every facility dnd5e lists, and no other", () => {
    const special = FACILITY_KIT.filter((r) => r.kind === "special");
    const basic = FACILITY_KIT.filter((r) => r.kind === "basic");

    expect(special.map((r) => r.subtype).sort()).toEqual(
      [...DND5E_SPECIAL].sort(),
    );
    expect(basic.map((r) => r.subtype).sort()).toEqual([...DND5E_BASIC].sort());
  });

  it("gives each special facility a level, an order, a size and hirelings", () => {
    for (const r of FACILITY_KIT.filter((x) => x.kind === "special")) {
      expect([5, 9, 13, 17]).toContain(r.level);
      expect(ORDERS).toContain(r.order);
      expect(["cramped", "roomy", "vast"]).toContain(r.size);
      expect(r.hirelings).toBeGreaterThanOrEqual(1);
    }
  });

  it("makes basic facilities cramped, with no order or hirelings", () => {
    for (const r of FACILITY_KIT.filter((x) => x.kind === "basic")) {
      expect(r).toMatchObject({ level: 5, order: "", size: "cramped" });
      expect(r.hirelings).toBe(0);
    }
  });

  it("holds the rules' numbers past level, order and size", () => {
    expect(row("barrack")).toMatchObject({ defenders: 12, enlargeable: true });
    expect(row("menagerie")).toMatchObject({
      level: 13,
      size: "vast",
      hirelings: 2,
      defenders: 4,
    });
    expect(row("storehouse").trade).toEqual({ stock: 500, profit: 10 });
    expect(row("stable")).toMatchObject({
      enlargeable: true,
      trade: { creatures: 3, profit: 20 },
    });
    expect(row("warRoom")).toMatchObject({ level: 17, hirelings: 10 });
    expect(row("workshop")).toMatchObject({ hirelings: 3, enlargeable: true });
    expect(row("reliquary")).toMatchObject({
      size: "cramped",
      order: "harvest",
    });
    expect(row("arcaneStudy").enlargeable).toBeUndefined();
  });

  it("points each at one of Foundry's core icons", () => {
    for (const r of FACILITY_KIT)
      expect(r.icon).toMatch(/^icons\/[a-z0-9/-]+\.webp$/);
  });
});
