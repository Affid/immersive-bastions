// Room labels on the map, end to end with a GM and a player in two
// browsers that draw the canvas (the other tests skip it): the player
// sees her rooms' labels on the level she views, never a hidden region's
// or another character's, and the GM's "Bastion room" field says who
// sees each label and where. Everything is named "E2E Labels".
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const ANN = "E2E Labels Ann";
let gm: Visitor;
let player: Visitor;

function evaluate<T>(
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

const CLEAN = `
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Labels"))) await a.delete();
  for (const s of game.scenes.filter((s) => s.name.startsWith("E2E Labels"))) await s.delete();
  for (const f of game.folders.filter((f) => f.name.startsWith("E2E Labels"))) await f.delete();
`;

/** The labels this user's map shows, as text, sorted. */
const LABELS = `
  const layer = canvas.ready ? canvas.interface.getChildByName("${M}-rooms") : null;
  return (layer?.children ?? []).map((box) => box.children.find((c) => typeof c.text === "string")?.text).sort();
`;

function labels(page: Page): Promise<string[]> {
  return evaluate<string[]>(page, LABELS);
}

/**
 * Views the keep on `level` ("" for the level the scene opens on). A
 * client still drawing the active scene holds socket events back until
 * it is done, the new scene's among them, and can't switch scenes yet.
 */
async function view(page: Page, level: string): Promise<void> {
  await evaluate(
    page,
    `const until = Date.now() + 60000;
    while ((canvas.loading || !game.scenes.getName("E2E Labels Keep")) && Date.now() < until)
      await new Promise((r) => setTimeout(r, 100));
    const scene = game.scenes.getName("E2E Labels Keep");
    await scene.view();
    if (arg) await scene.view({ level: scene.levels.getName(arg).id });`,
    level,
  );
}

/** The "Bastion room" field's line on a region's configuration. */
async function seenLine(region: string): Promise<string> {
  const id = await evaluate<string>(
    gm.page,
    `const sheet = game.scenes.getName("E2E Labels Keep").regions.getName(arg).sheet;
    await sheet.render({ force: true });
    return sheet.id;`,
    region,
  );
  const line = gm.page.locator(`#${id} [data-ib-seen]`);
  await expect(line).toHaveCount(1);
  return (await line.textContent()) ?? "";
}

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster", { canvas: true });
  player = await joinWorld(browser, "Player1", { canvas: true });
  await evaluate(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const facility = (name, value, subtype) => ({ name, type: "facility",
      system: { type: { value, subtype }, building: { built: true } } });
    const ann = await Actor.create({ name: "${ANN}", type: "character", ownership: { default: 0, [playerId]: 3 } });
    // Created items don't always come back in the order asked: found by name.
    await ann.createEmbeddedDocuments("Item", [
      facility("Smithy", "special", "smithy"), facility("Library", "special", "library"),
      facility("Kitchen", "basic", "kitchen")]);
    const [smithy, library, kitchen] = ["Smithy", "Library", "Kitchen"].map((n) => ann.items.getName(n));
    const folder = await Folder.create({ name: "E2E Labels Retired", type: "Actor" });
    const twin = await Actor.create({ name: "${ANN}", type: "character", folder: folder.id });
    const [twinSmithy] = await twin.createEmbeddedDocuments("Item", [facility("Smithy", "special", "smithy")]);
    const scene = await Scene.create({ name: "E2E Labels Keep", width: 3000, height: 2000, ownership: { default: 2 } });
    await scene.levels.contents[0].update({ name: "Ground" });
    const [up] = await scene.createEmbeddedDocuments("Level", [{ name: "Upstairs", elevation: { bottom: 10, top: 20 } }]);
    const rect = (x, y, width = 400) => [{ type: "rectangle", x, y, width, height: 300 }];
    const bind = (item) => ({ "${M}": { facilityUuid: item.uuid } });
    await scene.createEmbeddedDocuments("Region", [
      { name: "Forge", shapes: rect(100, 100), flags: bind(smithy) },
      { name: "Study", shapes: rect(700, 100), hidden: true, flags: bind(library) },
      { name: "Old forge", shapes: rect(1300, 100), flags: bind(twinSmithy) },
      { name: "Kitchen", shapes: rect(100, 700, 150), levels: [up.id], flags: bind(kitchen) },
    ]);`,
  );
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("the player sees only her rooms on the level she views, while the GM sees every room of his", async () => {
  // Two canvases drawn in software, each scene drawn twice.
  test.setTimeout(240_000);

  // Act: the GM looks Upstairs, the player at the level the scene opens on
  await view(gm.page, "Upstairs");
  await view(player.page, "");

  // Assert
  await expect
    .poll(() => labels(gm.page))
    .toEqual([
      "○ Kitchen: idle",
      "○ Library: idle",
      "○ Smithy: idle",
      "○ Smithy: idle",
    ]);
  await expect.poll(() => labels(player.page)).toEqual(["○ Smithy: idle"]);

  // Act: the player goes Upstairs too
  await view(player.page, "Upstairs");

  // Assert
  await expect
    .poll(() => labels(player.page))
    .toEqual(["○ Kitchen: idle", "○ Smithy: idle"]);
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});

test("a narrow room's label is no wider than the room", async () => {
  const width = await evaluate<number>(
    player.page,
    `const layer = canvas.interface.getChildByName("${M}-rooms");
    const box = layer.children.find((b) => b.children.some((c) => c.text?.includes("Kitchen")));
    return box.children[0].width;`,
  );

  expect(width).toBeGreaterThan(140);
  expect(width).toBeLessThanOrEqual(151);
});

test("the GM's field says who sees each label, and where", async () => {
  expect(await seenLine("Study")).toBe(
    "Players don't see this label: the region is hidden.",
  );
  expect(await seenLine("Kitchen")).toBe(
    `Only on Upstairs: players who view another level of this scene don't see this label. Only the owners of ${ANN} see this label: Player1.`,
  );
  expect(await seenLine("Old forge")).toBe(
    `No player owns ${ANN}, so only GMs see this label.`,
  );
  const options = await evaluate<string[]>(
    gm.page,
    `const sheet = game.scenes.getName("E2E Labels Keep").regions.getName("Old forge").sheet;
    return [...sheet.element.querySelectorAll("[data-ib-room] option")].map((o) => o.textContent);`,
  );
  expect(options).toContain(`${ANN} (E2E Labels Retired): Smithy`);
});

test("linking a region to the player's facility tells the GM and shows her the label", async () => {
  // Act: the GM picks the player's own Smithy for the old forge
  const line = await evaluate<string>(
    gm.page,
    `const scene = game.scenes.getName("E2E Labels Keep");
    const sheet = scene.regions.getName("Old forge").sheet;
    const mine = game.actors.find((a) => a.name === "${ANN}" && !a.folder).items.getName("Smithy");
    const select = sheet.element.querySelector("[data-ib-room]");
    select.value = mine.uuid;
    select.dispatchEvent(new Event("change"));
    return sheet.element.querySelector("[data-ib-seen]").textContent;`,
  );

  // Assert
  expect(line).toBe(`Only the owners of ${ANN} see this label: Player1.`);
  await expect
    .poll(() => labels(player.page))
    .toEqual(["○ Kitchen: idle", "○ Smithy: idle", "○ Smithy: idle"]);
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});

test("a room moved off the player's level loses its label, and gets it back on every level", async () => {
  // Act
  await evaluate(
    gm.page,
    `const scene = game.scenes.getName("E2E Labels Keep");
    await scene.regions.getName("Kitchen").update({ levels: [scene.levels.getName("Ground").id] });`,
  );

  // Assert
  await expect
    .poll(() => labels(player.page))
    .toEqual(["○ Smithy: idle", "○ Smithy: idle"]);

  // Act
  await evaluate(
    gm.page,
    `await game.scenes.getName("E2E Labels Keep").regions.getName("Kitchen").update({ levels: [] });`,
  );

  // Assert
  await expect
    .poll(() => labels(player.page))
    .toEqual(["○ Kitchen: idle", "○ Smithy: idle", "○ Smithy: idle"]);
});
