// Drawing rooms, end to end, with a GM whose client draws the canvas: the
// Facilities tab says where each facility is on the map and how many
// aren't drawn on the viewed scene; "Draw rooms on this scene" switches to
// the Regions layer, and each rectangle the GM drags on the canvas becomes
// the next facility's room, named after it, without opening its settings;
// Esc and viewing another scene end a drawing. Everything is named
// "E2E Draw".
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const KEEP = "E2E Draw Keep";
const CELLAR = "E2E Draw Cellar";
let gm: Visitor;
let ctx: {
  readonly arinId: string;
  readonly arinUuid: string;
  /** The facilities with no room on the keep, in the character's order. */
  readonly undrawn: readonly [string, string];
};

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
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Draw"))) await a.delete();
  for (const s of game.scenes.filter((s) => s.name.startsWith("E2E Draw"))) await s.delete();
  for (const f of game.folders.filter((f) => f.name.startsWith("E2E Draw"))) await f.delete();
`;

/** Views a scene and waits until its canvas is drawn. */
async function view(name: string): Promise<void> {
  await evaluate(
    gm.page,
    `const until = Date.now() + 60000;
    while ((canvas.loading || !game.scenes.getName(arg)) && Date.now() < until)
      await new Promise((r) => setTimeout(r, 100));
    await game.scenes.getName(arg).view();
    while ((canvas.loading || !canvas.ready || canvas.scene?.name !== arg) && Date.now() < until)
      await new Promise((r) => setTimeout(r, 100));`,
    name,
  );
}

const windowOf = () => gm.page.locator(`#${M}-bastion-${ctx.arinId}`);
const banner = () => gm.page.locator(".ib-draw-banner");
const notice = (text: string) =>
  gm.page.locator("#notifications .notification", { hasText: text });

async function openFacilities(): Promise<void> {
  await evaluate(
    gm.page,
    `game.modules.get("${M}").api.bastion.open(arg.arinUuid, "facilities");`,
    ctx,
  );
  await expect(windowOf().locator(".ib-slotbar")).toBeVisible();
}

/** A card on the Facilities tab, by its facility's name. */
const card = (name: string) =>
  windowOf().locator(".ib-fcard", { has: gm.page.getByText(name) });

/** Drags a rectangle on the canvas, `dx` pixels right of the middle. */
async function dragRoom(dx: number): Promise<void> {
  const size = gm.page.viewportSize() ?? { width: 1280, height: 720 };
  const x = size.width / 2 + dx;
  const y = size.height / 2;
  await gm.page.mouse.move(x, y);
  await gm.page.mouse.down();
  await gm.page.mouse.move(x + 140, y + 100, { steps: 12 });
  await gm.page.mouse.up();
}

/** The regions of the keep: name and facility, sorted by name. */
function keepRooms(): Promise<string[]> {
  return evaluate<string[]>(
    gm.page,
    `const scene = game.scenes.getName("${KEEP}");
    return scene.regions.contents
      .map((r) => r.name + ": " + (fromUuidSync(r.getFlag("${M}", "facilityUuid") ?? "")?.name ?? "none"))
      .sort();`,
  );
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster", { canvas: true });
  ctx = await evaluate(
    gm.page,
    `${CLEAN}
    const facility = (name, value, subtype) => ({ name, type: "facility",
      system: { type: { value, subtype }, building: { built: true } } });
    const arin = await Actor.create({ name: "E2E Draw Arin", type: "character" });
    await arin.createEmbeddedDocuments("Item", [
      facility("Library", "special", "library"), facility("Smithy", "special", "smithy"),
      facility("Bedroom", "basic", "bedroom")]);
    const library = arin.items.getName("Library");
    const bind = { "${M}": { facilityUuid: library.uuid } };
    const rect = [{ type: "rectangle", x: 100, y: 100, width: 300, height: 200 }];
    for (const name of ["${KEEP}", "${CELLAR}"]) {
      const scene = await Scene.create({ name, width: 3000, height: 2000 });
      await scene.createEmbeddedDocuments("Region", [{ name: "Old study", shapes: rect, flags: bind }]);
    }
    // Drawn in the character's order, which Foundry keeps, not creation's.
    const undrawn = arin.items.filter((i) => i.type === "facility" && i.id !== library.id).map((i) => i.name);
    return { arinId: arin.id, arinUuid: arin.uuid, undrawn };`,
  );
  await view(KEEP);
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await gm.close();
});

test("the Facilities tab says what isn't drawn on the viewed scene, and where each facility is", async () => {
  // Act
  await openFacilities();

  // Assert
  await expect(windowOf().locator(".ib-slotbar")).toContainText(
    `${KEEP}: 2 of 3 facilities aren't drawn yet.`,
  );
  await expect(card("Library")).toContainText(
    `On the map: ${KEEP}, ${CELLAR}.`,
  );
  await expect(card("Smithy")).toContainText(`On the map: not on ${KEEP} yet.`);
  expect(gm.errors).toEqual([]);
});

test("each rectangle drawn becomes the next facility's room, named after it", async () => {
  // Arrange
  test.setTimeout(120_000);
  await windowOf()
    .getByRole("button", { name: "Draw rooms on this scene" })
    .click();
  const [first, second] = ctx.undrawn;
  await expect(banner()).toContainText(`Draw: ${first}`);
  await expect(banner()).toContainText("(1 of 2)");
  const tool = await evaluate<string>(
    gm.page,
    `return ui.controls.control.name + "/" + ui.controls.tool.name;`,
  );
  expect(tool).toBe("regions/rectangle");
  // The window would cover the canvas.
  await evaluate(
    gm.page,
    `await foundry.applications.instances.get("${M}-bastion-${ctx.arinId}")?.close();`,
  );

  // Act
  await dragRoom(-200);
  await expect(banner()).toContainText(`Draw: ${second}`);
  const afterFirst = await evaluate<{ controlled: number; open: boolean }>(
    gm.page,
    `const region = game.scenes.getName("${KEEP}").regions.getName("${first}");
    return { controlled: canvas.regions.controlled.length, open: !!region?.sheet?.rendered };`,
  );
  await dragRoom(100);

  // Assert
  expect(afterFirst).toEqual({ controlled: 0, open: false });
  await expect(banner()).toHaveCount(0);
  await expect(
    notice(`2 rooms drawn on ${KEEP}: ${first}, ${second}.`),
  ).toBeVisible();
  expect(await keepRooms()).toEqual([
    "Bedroom: Bedroom",
    "Old study: Library",
    "Smithy: Smithy",
  ]);
  expect(gm.errors).toEqual([]);
});

test("Esc ends a drawing without closing the window, and every facility counts as drawn", async () => {
  // Arrange
  await openFacilities();
  await expect(windowOf().locator(".ib-slotbar")).toContainText(
    `${KEEP}: every facility is drawn.`,
  );
  await expect(
    windowOf().getByRole("button", { name: "Draw rooms on this scene" }),
  ).toHaveCount(0);
  await windowOf()
    .getByRole("button", { name: "Draw Library on the map" })
    .click();
  await expect(banner()).toContainText("Draw: Library");

  // Act
  await gm.page.keyboard.press("Escape");

  // Assert
  await expect(banner()).toHaveCount(0);
  await expect(
    notice(`No room drawn on ${KEEP}. Not drawn: Library.`),
  ).toBeVisible();
  await expect(windowOf()).toBeVisible();
});

test("viewing another scene ends a drawing", async () => {
  // Arrange
  test.setTimeout(120_000);
  await windowOf()
    .getByRole("button", { name: "Draw Smithy on the map" })
    .click();
  await expect(banner()).toContainText("Draw: Smithy");

  // Act
  await view(CELLAR);

  // Assert
  await expect(banner()).toHaveCount(0);
  await expect(
    notice(`No room drawn on ${KEEP}. Not drawn: Smithy.`),
  ).toBeVisible();
  await expect(windowOf().locator(".ib-slotbar")).toContainText(
    `${CELLAR}: 2 of 3 facilities aren't drawn yet.`,
  );
  expect(await keepRooms()).toHaveLength(3);
  expect(gm.errors).toEqual([]);
});
