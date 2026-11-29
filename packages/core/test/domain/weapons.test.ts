import { describe, expect, it } from "vitest";
import { WEAPONS, isWeapon, weaponCategory } from "../../src/domain/weapons.ts";

describe("the base weapons", () => {
  it("knows dnd5e's 38 base weapons, 14 of them Simple", () => {
    expect(WEAPONS).toHaveLength(38);
    expect(WEAPONS.filter((w) => weaponCategory(w) === "sim")).toHaveLength(14);
  });

  it("tells a weapon kind and its category", () => {
    expect(isWeapon("longsword")).toBe(true);
    expect(isWeapon("lightsaber")).toBe(false);
    expect(isWeapon("constructor")).toBe(false);
    expect(weaponCategory("dagger")).toBe("sim");
    expect(weaponCategory("longsword")).toBe("mar");
  });
});
