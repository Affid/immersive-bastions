import { describe, expect, it } from "vitest";
import {
  isMuseumCharm,
  MANIFEST_CHARMS,
  MANIFEST_PLANES,
  manifestCharm,
  MUSEUM_CHARMS,
  MUSEUM_ORIGINS,
  museumCharm,
} from "../../src/domain/khorvaire-charms.ts";

describe("the Manifest Zone's and the Museum's charm keys", () => {
  it("names the 11 planes with a charm and the 5 origins", () => {
    expect(MANIFEST_PLANES).toEqual([
      "daanvi",
      "dolurrh",
      "fernia",
      "irian",
      "lamannia",
      "mabar",
      "risia",
      "shavarath",
      "syrania",
      "thelanis",
      "xoriat",
    ]);
    expect(MUSEUM_ORIGINS).toEqual([
      "argonnessen",
      "ashtakala",
      "dhakaan",
      "khyber",
      "xendrik",
    ]);
  });

  it("gives one key per plane and per origin, apart from the room kinds", () => {
    // Act
    const fernia = manifestCharm("fernia");
    const xendrik = museumCharm("xendrik");

    // Assert
    expect(fernia).toBe("manifestFernia");
    expect(xendrik).toBe("museumXendrik");
    expect(MANIFEST_CHARMS).toHaveLength(11);
    expect(MANIFEST_CHARMS[0]).toBe("manifestDaanvi");
    expect(MUSEUM_CHARMS).toEqual([
      "museumArgonnessen",
      "museumAshtakala",
      "museumDhakaan",
      "museumKhyber",
      "museumXendrik",
    ]);
  });

  it("tells a Museum charm from the others", () => {
    expect(isMuseumCharm("museumKhyber")).toBe(true);
    expect(isMuseumCharm("manifestFernia")).toBe(false);
    expect(isMuseumCharm("sanctum")).toBe(false);
    expect(isMuseumCharm("museum")).toBe(false);
  });
});
