// Rooms on the map, end to end in this project's Foundry world: a scene
// region bound to a facility reports the room's state through the api.
// The tests run without a canvas (core.noCanvas), so the overlay's
// drawing itself is covered by unit tests.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
let gm: Visitor;

function evaluate<T>(
  page: Page,
  script: string,
  arg: unknown = null,
): Promise<T> {
  return page.evaluate<T>(
    `(async (arg) => { ${script} })(${JSON.stringify(arg)})`,
  );
}

const CLEAN = `
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Rooms"))) await a.delete();
  for (const s of game.scenes.filter((s) => s.name.startsWith("E2E Rooms"))) await s.delete();
`;

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await gm.close();
});

test("a region bound to a facility reports what the room is doing", async () => {
  // Arrange: a Smithy halfway through a craft order, and a scene region bound to it
  const rooms = await evaluate<
    { facilityName: string; state: { status: string; daysLeft: number } }[]
  >(
    gm.page,
    `${CLEAN}
    const hero = await Actor.create({ name: "E2E Rooms Hero", type: "character" });
    const [smithy] = await hero.createEmbeddedDocuments("Item", [{
      name: "E2E Rooms Smithy", type: "facility",
      system: { type: { value: "special", subtype: "smithy" }, order: "craft", building: { built: true },
        progress: { value: 3, max: 7, order: "craft" } },
    }]);
    const scene = await Scene.create({ name: "E2E Rooms Keep" });
    await scene.createEmbeddedDocuments("Region", [{
      name: "Forge room",
      shapes: [{ type: "rectangle", x: 100, y: 100, width: 400, height: 300 }],
      flags: { "${M}": { facilityUuid: smithy.uuid } },
    }]);

    // Act
    return game.modules.get("${M}").api.bastion.rooms(scene.uuid);`,
  );

  // Assert
  expect(rooms).toHaveLength(1);
  expect(rooms[0]).toMatchObject({
    facilityName: "E2E Rooms Smithy",
    state: { status: "working", daysLeft: 4 },
  });
  expect(gm.errors).toEqual([]);
});
