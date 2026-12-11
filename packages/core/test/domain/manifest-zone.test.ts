import { describe, expect, it } from "vitest";
import en from "../../lang/en.json";
import {
  MANIFEST_PLANES,
  canPickPlane,
  isManifestPlane,
  readPlane,
} from "../../src/domain/khorvaire-charms.ts";
import { MANIFEST_ZONE } from "../../src/domain/khorvaire-rooms.ts";
import { hasOutcome, outcomeOf } from "../../src/domain/outcomes.ts";

describe("the Manifest Zone's plane", () => {
  it("knows the 11 planes with a charm, and nothing else", () => {
    expect(isManifestPlane("fernia")).toBe(true);
    expect(isManifestPlane("xoriat")).toBe(true);
    expect(isManifestPlane("kythri")).toBe(false);
    expect(isManifestPlane("Fernia")).toBe(false);
    expect(isManifestPlane(3)).toBe(false);
  });

  it("reads a stored plane, and leaves out anything else", () => {
    expect(readPlane("daanvi")).toBe("daanvi");
    expect(readPlane("dal-quor")).toBeUndefined();
    expect(readPlane(undefined)).toBeUndefined();
    expect(readPlane(["fernia"])).toBeUndefined();
  });

  it("names every plane, Irian and Xoriat as the book does", () => {
    // Arrange
    const names: Readonly<Record<string, string>> =
      en["immersive-bastions"].zone.plane;

    // Act
    const missing = MANIFEST_PLANES.filter((plane) => !names[plane]);

    // Assert
    expect(missing).toEqual([]);
    expect(names.irian).toBe("Irian, the Eternal Dawn");
    expect(names.xoriat).toBe("Xoriat, the Realm of Delirium");
  });

  it("lets the owner pick it once, and a GM at any time", () => {
    expect(canPickPlane(undefined, false)).toBe(true);
    expect(canPickPlane("fernia", false)).toBe(false);
    expect(canPickPlane("fernia", true)).toBe(true);
    expect(canPickPlane(undefined, true)).toBe(true);
  });
});

describe("the Manifest Zone's Empower", () => {
  it("has an outcome of its own, the charm", () => {
    expect(outcomeOf(MANIFEST_ZONE, "empower")).toBe("manifest");
    expect(hasOutcome(MANIFEST_ZONE, "empower")).toBe(true);
  });

  it("gives nothing to the Zone's other orders", () => {
    expect(outcomeOf(MANIFEST_ZONE, "enlarge")).toBeUndefined();
    expect(outcomeOf(MANIFEST_ZONE, "maintain")).toBeUndefined();
  });
});
