import { afterEach, describe, expect, it, vi } from "vitest";
import {
  liveWeaponChoices,
  liveWeaponName,
} from "../../src/foundry/live-weapons.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("liveWeaponName", () => {
  it("names a weapon by its base item, else by its key", () => {
    // Arrange
    vi.stubGlobal("CONFIG", {
      DND5E: { weaponIds: { longsword: "Compendium.dnd5e.x.Item.ls" } },
    });
    vi.stubGlobal("fromUuidSync", (uuid: string) =>
      uuid.endsWith(".ls") ? { name: "Longsword" } : null,
    );

    // Act / Assert
    expect(liveWeaponName("longsword")).toBe("Longsword");
    expect(liveWeaponName("dagger")).toBe("dagger");
    expect(liveWeaponChoices()).toHaveLength(38);
  });

  it("falls back to the key when the lookup throws", () => {
    vi.stubGlobal("CONFIG", { DND5E: { weaponIds: { club: "Compendium.x" } } });
    vi.stubGlobal("fromUuidSync", () => {
      throw new Error("not loaded");
    });
    expect(liveWeaponName("club")).toBe("club");
  });
});
