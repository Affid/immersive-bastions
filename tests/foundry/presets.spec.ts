// Room presets, end to end with a GM and a player in two browsers: the GM
// captures a room's idle and working looks from the presets window on two
// scenes, a player's order turns the room to working on both at once and
// the player sees it, a copied placeable loses its tag, and a deleted one
// counts as missing until forgotten. The tests run without a canvas, so
// presets work on documents here; the undo history needs a drawn canvas
// and is covered by unit tests. Everything is named "E2E Presets".
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";

interface Room {
  sceneId: string;
  regionId: string;
  regionUuid: string;
  tileId: string;
  doorId: string;
  lightId: string;
}

interface Ctx {
  heroId: string;
  libraryId: string;
  rooms: Room[];
}

let gm: Visitor;
let player: Visitor;
let ctx: Ctx;

async function evaluate<T>(
  page: Page,
  script: string,
  arg: unknown = null,
): Promise<T> {
  // The script is a function body run in the page, where Foundry's
  // globals are in scope; `arg` is its argument, passed as JSON.
  return page.evaluate<T>(
    `(async (arg) => { ${script} })(${JSON.stringify(arg)})`,
  );
}

async function waitFor(
  page: Page,
  script: string,
  arg: unknown = null,
): Promise<void> {
  await expect
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 20_000 })
    .toBe(true);
}

const CLEAN = `
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Presets"))) await a.delete();
  for (const s of game.scenes.filter((s) => s.name.startsWith("E2E Presets"))) await s.delete();
`;

/** One scene with the study: a candle tile, a door and a lamp inside. */
const KEEP = `
  async function keep(name, facilityUuid) {
    const scene = await Scene.create({ name, width: 2000, height: 2000, ownership: { default: 2 } });
    const [region] = await scene.createEmbeddedDocuments("Region", [{
      name: "Study", shapes: [{ type: "rectangle", x: 100, y: 100, width: 400, height: 300 }],
      flags: { "${M}": { facilityUuid } },
    }]);
    const [tile] = await scene.createEmbeddedDocuments("Tile", [{
      x: 300, y: 250, width: 100, height: 100, hidden: true, texture: { src: "icons/svg/light.svg" } }]);
    const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [200, 150, 200, 250], door: 1, ds: 0 }]);
    const [light] = await scene.createEmbeddedDocuments("AmbientLight", [{
      x: 320, y: 260, config: { dim: 5, bright: 0 } }]);
    // A drawing nobody typed on has no text at all.
    await scene.createEmbeddedDocuments("Drawing", [{
      x: 260, y: 200, shape: { type: "r", width: 40, height: 40 } }]);
    return { sceneId: scene.id, regionId: region.id, regionUuid: region.uuid,
      tileId: tile.id, doorId: door.id, lightId: light.id };
  }
`;

/** What a room's placeables look like now, on its scene. */
const LOOK = `
  const scene = game.scenes.get(arg.sceneId);
  const tile = scene.tiles.get(arg.tileId);
  const door = scene.walls.get(arg.doorId);
  const light = scene.lights.get(arg.lightId);
  const region = scene.regions.get(arg.regionId);
`;

const button = (room: Room, action: string, state = ""): string =>
  `#${M}-presets-${room.regionId} [data-ib-preset="${action}"]${state ? `[data-ib-state="${state}"]` : ""}`;

function room(i: number): Room {
  const found = ctx.rooms[i];
  if (!found) throw new Error(`No room ${String(i)}`);
  return found;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}${KEEP}
    await game.settings.set("${M}", "applyPresets", true);
    const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({ name: "E2E Presets Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 } });
    const [library] = await hero.createEmbeddedDocuments("Item", [{
      name: "E2E Presets Library", type: "facility",
      system: { type: { value: "special", subtype: "library" }, order: "research",
        building: { built: true }, size: "roomy" } }]);
    const rooms = [await keep("E2E Presets Keep", library.uuid), await keep("E2E Presets Tower", library.uuid)];
    return { heroId: hero.id, libraryId: library.id, rooms };`,
  );
  await waitFor(
    gm.page,
    `return !!game.actors.get(arg.heroId).getFlag("${M}", "bastionActor");`,
    ctx,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

/** Captures idle as the room is, working with the candles lit, the door open and the lamp up. */
async function captureBoth(r: Room): Promise<void> {
  await gm.page.locator(button(r, "capture", "idle")).click();
  // The watch marks idle as shown before the room is rearranged.
  await waitFor(
    gm.page,
    `${LOOK} return region.getFlag("${M}", "presetApplied") === "idle";`,
    r,
  );
  await evaluate(
    gm.page,
    `${LOOK}
    await tile.update({ hidden: false });
    await door.update({ ds: 1 });
    await light.update({ "config.dim": 20 });`,
    r,
  );
  await gm.page.locator(button(r, "capture", "working")).click();
  await waitFor(
    gm.page,
    `${LOOK} return !!region.getFlag("${M}", "presets")?.working;`,
    r,
  );
  await gm.page.locator(button(r, "show", "idle")).click();
}

test("the GM captures a room's idle and working looks, from the region's field and the api", async () => {
  // Act: the first room from its region's "Bastion room" field
  await evaluate(
    gm.page,
    `await game.scenes.get(arg.sceneId).regions.get(arg.regionId).sheet.render(true);`,
    room(0),
  );
  await gm.page.locator("[data-ib-presets]").click();
  await captureBoth(room(0));
  // ...and the second from the api
  expect(
    await evaluate<boolean>(
      gm.page,
      `return game.modules.get("${M}").api.bastion.presets(arg.regionUuid);`,
      room(1),
    ),
  ).toBe(true);
  await captureBoth(room(1));

  // Assert: both rooms hold four placeables per state, and look idle again
  for (const r of ctx.rooms)
    await waitFor(
      gm.page,
      `${LOOK}
      const presets = region.getFlag("${M}", "presets");
      return presets.idle.entries.length === 4 && presets.working.entries.length === 4
        && tile.hidden && door.ds === 0 && light.config.dim === 5;`,
      r,
    );
  await expect(
    gm.page.locator(button(room(0), "show", "working")),
  ).toBeEnabled();
  expect(gm.errors).toEqual([]);
});

test("a player's order turns the room to working on both scenes, and the player sees it", async () => {
  // Act: the player issues a free research order
  const issued = await evaluate<boolean>(
    player.page,
    `const f = game.actors.get(arg.heroId).items.get(arg.libraryId);
     const a = f.system.activities.find((x) => x.type === "order" && x.order === "research");
     return !!(await a.use({ costs: { days: 7, gold: 0 } }, { configure: false }, {}));`,
    ctx,
  );

  // Assert
  expect(issued).toBe(true);
  for (const r of ctx.rooms)
    await waitFor(
      gm.page,
      `${LOOK}
      return !tile.hidden && door.ds === 1 && light.config.dim === 20
        && region.getFlag("${M}", "presetApplied") === "working";`,
      r,
    );
  await waitFor(
    player.page,
    `${LOOK} return !tile.hidden && door.ds === 1;`,
    room(1),
  );
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});

test("a copied placeable loses its tag, and a deleted one counts as missing until forgotten", async () => {
  // Act: copy the candles, and remove the door
  const copyTag = await evaluate<unknown>(
    gm.page,
    `${LOOK}
    const [copy] = await scene.createEmbeddedDocuments("Tile", [tile.toObject()]);
    await door.delete();
    return copy.getFlag("${M}", "tag") ?? null;`,
    room(0),
  );

  // Assert: the first room's window, brought in front of the second's
  expect(copyTag).toBeNull();
  await evaluate(
    gm.page,
    `game.modules.get("${M}").api.bastion.presets(arg.regionUuid);`,
    room(0),
  );
  await expect(
    gm.page.locator(`#${M}-presets-${room(0).regionId} .ib-preset`).first(),
  ).toContainText("1 missing");
  await gm.page.locator(button(room(0), "forget", "idle")).click();
  await waitFor(
    gm.page,
    `${LOOK} return region.getFlag("${M}", "presets").idle.entries.length === 3;`,
    room(0),
  );
  expect(gm.errors).toEqual([]);
});
