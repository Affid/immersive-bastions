import { describe, expect, it } from "vitest";
import { meditationLineHtml } from "../../src/foundry/benefit-overview.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

describe("meditationLineHtml", () => {
  it("says where the owner meditates and for how many days so far", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(
      world,
      "meditationChamber",
    );
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag(M, "meditation", {
      facilityId: facility.id,
      days: 2,
      startedAt: 1,
    });

    // Act
    const html = meditationLineHtml(character, bastion, l);

    // Assert
    expect(html).toMatch(/^<section class="ib-card"><p>/);
    expect(html).toContain("benefits.overview.meditating");
    expect(html).toContain("&quot;days&quot;:&quot;2&quot;");
    expect((facility as unknown as FacilityItem).name).toBe("Smithy");
  });

  it("shows nothing without a meditation", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "meditationChamber");
    const bastion = await ensureStorage(world, character);
    expect(meditationLineHtml(character, bastion, l)).toBe("");
  });
});
