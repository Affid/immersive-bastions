import { describe, expect, it } from "vitest";
import { makesHtml, roomMakes } from "../../src/foundry/room-makes.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const EQ = "Compendium.dnd5e.equipment24.Item.";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

function room(subtype: string) {
  const world = fakeWorld();
  const { facility } = characterWithFacility(world, subtype, { size: "roomy" });
  return { world, facility, real: facility as unknown as FacilityItem };
}

describe("roomMakes", () => {
  it("names the Smithy's tool", () => {
    const { world, real } = room("smithy");
    expect(roomMakes(real, world.port)).toEqual({
      tools: ["immersive-bastions.crafts.tools.smith"],
      own: [],
      harvests: [],
    });
  });

  it("names the Workshop's chosen tools", async () => {
    const { world, facility, real } = room("workshop");
    expect(roomMakes(real, world.port)).toBeUndefined();
    await facility.setFlag(M, "workshopTools", ["mason"]);
    expect(roomMakes(real, world.port)?.tools).toEqual([
      "immersive-bastions.crafts.tools.mason",
    ]);
  });

  it("names a recipe room's own items from dnd5e", () => {
    const { world, real } = room("sacristy");
    world.documents.set(`${EQ}phbagHolyWater00`, { name: "Holy Water" });
    expect(roomMakes(real, world.port)?.own).toEqual(["Holy Water"]);
  });

  it("gives a Garden's harvest in the rules' numbers", async () => {
    const { world, facility, real } = room("garden");
    await facility.setFlag(M, "gardenTypes", ["food"]);
    world.documents.set(`${EQ}phbagRations0000`, { name: "Rations" });
    expect(roomMakes(real, world.port)?.harvests).toEqual(["100 Rations"]);
  });

  it("is undefined for rooms that make nothing listed", () => {
    const { world, real } = room("library");
    expect(roomMakes(real, world.port)).toBeUndefined();
  });
});

describe("makesHtml", () => {
  it("writes a line for each list that has names", () => {
    const html = makesHtml(
      { tools: ["Smith's Tools"], own: [], harvests: [] },
      l,
    );
    expect(html).toContain("makes.tools");
    expect(html).not.toContain("makes.own");
    expect(makesHtml(undefined, l)).toBe("");
  });

  it("escapes the names", () => {
    const html = makesHtml({ tools: [], own: ["<b>x</b>"], harvests: [] }, l);
    expect(html).not.toContain("<b>");
  });
});
