// The Bastion window's Storage tab, end to end with a GM and a player in
// two browsers (docs/PLAN-PLAY-FIXES.md 7): the tab after Facilities, the
// purse working in place (Deposit and Take rows through the GM's client,
// refused while the owner is away, for the GM still open), each
// facility's items with Take and a drag the sheet's drop takes, a
// Storehouse's goods, and the facilities with nothing stored on one
// line. Everything a test creates is named "E2E Storage" and deleted
// afterwards.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";

interface Ctx {
  heroId: string;
  heroUuid: string;
  smithyUuid: string;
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
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Storage"))) await a.delete();
`;

/** The hero and its bastion actor, through the module's pointer. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
`;

const presence = (away: boolean) => `
  await game.modules.get("${M}").api.bastion.setPresence(arg.heroUuid,
    { away: ${String(away)}, canCommunicate: ${String(away)}, outOfCommission: false });
`;

const windowOf = (page: Page): Locator =>
  page.locator(`#${M}-bastion-${ctx.heroId}`);

const panelOf = (page: Page): Locator =>
  windowOf(page).locator('[data-ib-panel="storage"]');

/** Opens the hero's Bastion window on its Storage tab. */
async function openStorage(page: Page): Promise<Locator> {
  await evaluate(
    page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, "storage");`,
    ctx,
  );
  const panel = panelOf(page);
  await expect(panel).toBeVisible({ timeout: 15_000 });
  return panel;
}

const facility = (name: string, system: object) => ({
  name,
  type: "facility",
  system: { building: { built: true }, size: "roomy", ...system },
});

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({ name: "E2E Storage Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 50 } } });
    // dnd5e shows the Bastion tab from level 5.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Storage Fighter", type: "class", system: { levels: 5 } }]);
    // By name: Foundry doesn't promise the created items' order.
    const created = await hero.createEmbeddedDocuments("Item", [
      ${JSON.stringify(facility("E2E Storage Smithy", { type: { value: "special", subtype: "smithy" } }))},
      ${JSON.stringify(facility("E2E Storage Storehouse", { type: { value: "special", subtype: "storehouse" } }))},
      ${JSON.stringify(facility("E2E Storage Bedroom", { type: { value: "basic", subtype: "bedroom" } }))},
    ]);
    const smithy = created.find((i) => i.name === "E2E Storage Smithy");
    return { heroId: hero.id, heroUuid: hero.uuid, smithyUuid: smithy.uuid };`,
  );
  // The GM's client makes each facility's storage when it is built.
  const box = `storage?.items.find((i) => i.type === "container"
    && i.getFlag("${M}", "facilityUuid") === arg.smithyUuid)`;
  await waitFor(gm.page, `${STATE} return !!${box};`, ctx);
  // The Smithy's storage with two items; the Storehouse's goods; coins in
  // the purse.
  await evaluate(
    gm.page,
    `${STATE}
    const store = hero.items.find((i) => i.name === "E2E Storage Storehouse");
    await store.update({ "system.trade.stock.value": 450, "system.trade.stock.max": 500 });
    await storage.update({ "system.currency.gp": 125 });
    const box = ${box};
    await storage.createEmbeddedDocuments("Item", [
      { name: "E2E Storage Longsword", type: "weapon", system: { container: box.id } },
      { name: "E2E Storage Shield", type: "equipment", system: { container: box.id } },
    ]);`,
    ctx,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("the Storage tab follows Facilities, with the purse first and each facility's items", async () => {
  // Act
  const panel = await openStorage(player.page);

  // Assert: the tab order, keyboard included
  const tabs = windowOf(player.page).locator('[role="tab"]');
  await expect(tabs).toHaveCount(8);
  await expect(tabs.nth(2)).toHaveAttribute("data-ib-tab", "storage");
  await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");
  await tabs.nth(2).press("ArrowLeft");
  await expect(tabs.nth(1)).toBeFocused();
  await tabs.nth(1).press("ArrowRight");
  await expect(tabs.nth(2)).toBeFocused();
  // The purse in the sheet's coin row, with dnd5e's coin icons
  await expect(
    panel.locator("section.currency i.currency.gp").first(),
  ).toBeAttached();
  await expect(
    panel.locator('section.currency input[readonly][aria-label="Gold"]'),
  ).toHaveValue("125");
  // The Smithy's items, with Take named for each
  const smithy = panel.locator("section.ib-card", {
    hasText: "E2E Storage Longsword",
  });
  await expect(smithy).toContainText("2 items");
  await expect(
    smithy.locator('[aria-label="Take E2E Storage Longsword"]'),
  ).toBeVisible();
  // The Storehouse's goods, a sum rather than items
  await expect(panel).toContainText("Goods are a sum, not items");
  await expect(panel).toContainText("Nothing stored: E2E Storage Bedroom.");
  expect(player.errors).toEqual([]);
});

test("Take moves an item to the character through the GM, and says where it went", async () => {
  // Act
  await panelOf(player.page)
    .locator('[aria-label="Take E2E Storage Longsword"]')
    .click();

  // Assert: moved, not copied
  await waitFor(
    gm.page,
    `${STATE}
    return hero.items.some((i) => i.name === "E2E Storage Longsword")
      && !storage.items.some((i) => i.name === "E2E Storage Longsword");`,
    ctx,
  );
  await expect(player.page.locator("#notifications")).toContainText(
    "The E2E Storage Longsword is now in E2E Storage Hero's inventory.",
  );
  // The tab redraws without it
  await expect(panelOf(player.page)).not.toContainText("E2E Storage Longsword");
  expect(player.errors).toEqual([]);
});

test("a stored item dragged onto the character's sheet is taken through the drop", async () => {
  // Act: the row's drag data, dropped as the sheet reports a drop
  const stopped = await evaluate<boolean>(
    player.page,
    `const row = document.querySelector("#${M}-bastion-" + arg.heroId + " [data-ib-panel='storage'] [data-ib-drag]");
     const data = new DataTransfer();
     row.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: data }));
     const hero = game.actors.get(arg.heroId);
     const dropped = JSON.parse(data.getData("text/plain"));
     return Hooks.call("dropActorSheetData", hero, hero.sheet, dropped) === false;`,
    ctx,
  );

  // Assert
  expect(stopped).toBe(true);
  await waitFor(
    gm.page,
    `${STATE}
    return hero.items.some((i) => i.name === "E2E Storage Shield")
      && !storage.items.some((i) => i.name === "E2E Storage Shield");`,
    ctx,
  );
  expect(player.errors).toEqual([]);
});

test("the purse's Deposit and Take rows move coins through the GM's client", async () => {
  // Arrange
  const panel = panelOf(player.page);

  // Act: 40 gp in, then 25 gp out
  await panel.locator('[data-ib-coins-in="gp"]').fill("40");
  await panel.locator("[data-ib-coins-deposit]").click();
  await waitFor(
    gm.page,
    `${STATE} return hero.system.currency.gp === 10 && storage.system.currency.gp === 165;`,
    ctx,
  );
  await panel.locator('[data-ib-coins-out="gp"]').fill("25");
  await panel.locator("[data-ib-coins-take]").click();

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return hero.system.currency.gp === 35 && storage.system.currency.gp === 140;`,
    ctx,
  );
  await expect(
    panel.locator('section.currency input[readonly][aria-label="Gold"]'),
  ).toHaveValue("140");
  expect(player.errors).toEqual([]);
});

test("while the owner is away the rows give way to a line, and the GM can still take coins", async () => {
  // Arrange
  await evaluate(gm.page, presence(true), ctx);

  // Act
  const panel = panelOf(player.page);
  await expect(panel.locator("[data-ib-coins-out]")).toHaveCount(0);
  await expect(panel).toContainText("While the owner is away");
  const gmPanel = await openStorage(gm.page);
  await gmPanel.locator('[data-ib-coins-out="gp"]').fill("10");
  await gmPanel.locator("[data-ib-coins-take]").click();

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return hero.system.currency.gp === 45 && storage.system.currency.gp === 130;`,
    ctx,
  );
  await evaluate(gm.page, presence(false), ctx);
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});
