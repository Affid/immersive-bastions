// The Bastion window, end to end with a GM and a player in two browsers:
// the player opens it from the sheet's Manage bastion and moves between
// its tabs by keyboard, opens the guide from a "?", opens a facility's
// storage from the Facilities tab and the general storage from the
// Storage tab, reached from the Overview's purse card, pays a
// cost waiting for payment from the Ledger tab through the GM's client,
// and maintains from the Overview tab, whose button fits a narrow window;
// the GM waives an entry from the
// same window. Everything is named "E2E Window".
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";

interface Ctx {
  heroId: string;
  heroUuid: string;
  smithyId: string;
  smithyUuid: string;
  swordUuid: string;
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
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Window"))) await a.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Window"))) await i.delete();
`;

/** The hero, its bastion actor and the bastion's ledger. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const ledger = Object.values(storage?.getFlag("${M}", "ledger") ?? {});
  const record = storage?.getFlag("${M}", "turnRecord") ?? {};
`;

const windowOf = (page: Page) => page.locator(`#${M}-bastion-${ctx.heroId}`);

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const sword = await Item.create({ name: "E2E Window Sword", type: "weapon",
      ownership: { default: 2 }, system: { price: { value: 15, denomination: "gp" } } });
    const hero = await Actor.create({ name: "E2E Window Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 0 } } });
    // dnd5e shows the Bastion tab from level 5.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Window Fighter", type: "class", system: { levels: 5 } }]);
    const [smithy] = await hero.createEmbeddedDocuments("Item", [{
      name: "E2E Window Smithy", type: "facility",
      system: { type: { value: "special", subtype: "smithy" }, order: "craft", building: { built: true }, size: "roomy" } }]);
    return { heroId: hero.id, heroUuid: hero.uuid, smithyId: smithy.id, smithyUuid: smithy.uuid, swordUuid: sword.uuid };`,
  );
  await waitFor(gm.page, `${STATE} return !!storage;`, ctx);
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("the player opens the window from the sheet's button and moves between tabs by keyboard", async () => {
  // Arrange
  await evaluate(
    player.page,
    `await game.actors.get(arg.heroId).sheet.render({ force: true });`,
    ctx,
  );
  const opener = ".immersive-bastions-sheet [data-ib-open-bastion]";
  await expect(player.page.locator(opener).first()).toBeAttached({
    timeout: 15_000,
  });

  // Act: the sheet's Bastion tab needn't be the one shown
  await evaluate(player.page, `document.querySelector("${opener}")?.click();`);
  const bastion = windowOf(player.page);
  await expect(bastion.locator('[role="tab"]')).toHaveCount(8, {
    timeout: 15_000,
  });

  // Assert: the open tab has the focus; the arrow keys and End move it
  await expect(bastion.locator('[data-ib-tab="overview"]')).toBeFocused();
  await player.page.keyboard.press("ArrowRight");
  await expect(bastion.locator('[data-ib-tab="facilities"]')).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(bastion.locator('[data-ib-panel="facilities"]')).toBeVisible();
  await expect(bastion.locator('[data-ib-panel="overview"]')).toBeHidden();
  await player.page.keyboard.press("End");
  await expect(bastion.locator('[data-ib-tab="guide"]')).toBeFocused();
  await expect(bastion.locator('[data-ib-panel="guide"]')).toBeVisible();
  expect(player.errors).toEqual([]);
});

test("a '?' opens the guide at its section", async () => {
  // Arrange: the window from the test above, back on the Overview
  const bastion = windowOf(player.page);
  await bastion.locator('[data-ib-tab="overview"]').click();

  // Act
  await bastion
    .locator('[data-ib-panel="overview"] [data-ib-guide-link="turns"]')
    .click();

  // Assert
  await expect(bastion.locator('[data-ib-panel="guide"]')).toBeVisible();
  await expect(bastion.locator('[data-ib-guide-sec="turns"]')).toBeFocused();
  await expect(bastion.locator('[data-ib-tab="guide"]')).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(player.errors).toEqual([]);
});

test("the player opens a facility's storage from the Facilities tab", async () => {
  // Arrange
  const bastion = windowOf(player.page);
  await bastion.locator('[data-ib-tab="facilities"]').click();

  // Act
  await bastion.locator(`[data-ib-room-storage="${ctx.smithyId}"]`).click();

  // Assert: the Smithy's container sheet is open
  await waitFor(
    player.page,
    `return [...foundry.applications.instances.values()].some(
       (app) => app.document?.getFlag?.("${M}", "facilityUuid") === arg.smithyUuid && app.rendered);`,
    ctx,
  );
  // Closed again, so it doesn't cover the window in the next tests.
  await evaluate(
    player.page,
    `for (const app of [...foundry.applications.instances.values()])
       if (app.document?.getFlag?.("${M}", "facilityUuid") === arg.smithyUuid) await app.close();`,
    ctx,
  );
  expect(player.errors).toEqual([]);
});

test("the player opens the general storage from the Storage tab, reached from the Overview's purse card", async () => {
  // Arrange: something goes into the bastion's general storage
  await evaluate(
    gm.page,
    `${STATE}
    const [box] = await storage.createEmbeddedDocuments("Item", [{ name: "E2E Window General",
      type: "container", flags: { "${M}": { general: true } } }]);
    await storage.createEmbeddedDocuments("Item", [{ name: "E2E Window Goblet", type: "loot",
      system: { container: box.id } }]);`,
    ctx,
  );
  const bastion = windowOf(player.page);
  await bastion.locator('[data-ib-tab="overview"]').click();

  // Act: the purse card's Storage opens the tab, whose general storage opens
  await bastion
    .locator('[data-ib-panel="overview"] [data-ib-show-tab="storage"]')
    .click();
  await expect(bastion.locator('[data-ib-tab="storage"]')).toBeFocused();
  const general = bastion
    .locator('[data-ib-panel="storage"] section.ib-card')
    .filter({ hasText: "E2E Window Goblet" });
  await general.locator("[data-ib-store-open]").first().click();

  // Assert: the general storage's sheet is open
  const isGeneral = `(app) => app.document?.getFlag?.("${M}", "general") === true`;
  await waitFor(
    player.page,
    `return [...foundry.applications.instances.values()].some((app) => (${isGeneral})(app) && app.rendered);`,
  );
  // Closed again, so it doesn't cover the window in the next tests.
  await evaluate(
    player.page,
    `for (const app of [...foundry.applications.instances.values()])
       if ((${isGeneral})(app)) await app.close();`,
  );
  expect(player.errors).toEqual([]);
});

test("a cost waiting for payment is paid from the Ledger tab through the GM", async () => {
  // Arrange: a craft with nothing to pay with waits; then the hero has gold
  await evaluate(
    player.page,
    `const f = game.actors.get(arg.heroId).items.get(arg.smithyId);
     const a = f.system.activities.find((x) => x.type === "order" && x.order === "craft");
     await a.use({ costs: { days: 7, gold: 0 }, craft: { item: arg.swordUuid, quantity: 1 } },
       { configure: false }, {});`,
    ctx,
  );
  await waitFor(
    gm.page,
    `${STATE} return ledger.some((e) => e.status === "awaiting" && e.facilityId === arg.smithyId);`,
    ctx,
  );
  await evaluate(
    gm.page,
    `${STATE} await hero.update({ "system.currency.gp": 50 });`,
    ctx,
  );
  const bastion = windowOf(player.page);
  await bastion.locator('[data-ib-tab="ledger"]').click();

  // Act
  await bastion.locator('[data-ib-ledger-how="pay"]').first().click();

  // Assert
  await waitFor(
    gm.page,
    `${STATE}
    return hero.system.currency.gp < 50
      && ledger.some((e) => e.status === "paid" && e.facilityId === arg.smithyId);`,
    ctx,
  );
  await expect(bastion.locator('[data-ib-ledger-how="pay"]')).toHaveCount(0);
  expect(player.errors).toEqual([]);
});

test("the GM waives an entry from the same window", async () => {
  // Arrange: an event's cost on the books
  await evaluate(
    gm.page,
    `${STATE}
    await storage.setFlag("${M}", "ledger.e2eEvent", { id: "e2eEvent", facilityId: arg.smithyId,
      source: "event", amountGp: 100, status: "awaiting", createdAt: game.time.worldTime });
    game.modules.get("${M}").api.bastion.open(arg.heroUuid, "ledger");`,
    ctx,
  );
  const bastion = windowOf(gm.page);

  // Act
  await bastion
    .locator('[data-ib-ledger-how="waive"][data-ib-ledger-entry="e2eEvent"]')
    .click();

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return ledger.find((e) => e.id === "e2eEvent")?.status === "waived";`,
    ctx,
  );
  expect(gm.errors).toEqual([]);
});

test("the Maintain button keeps its icon and label inside it in a narrow window", async () => {
  // Arrange: a new turn, undecided, and the window as wide as in the
  // owner's report (747 px), where the label spilled out on both sides
  await evaluate(
    gm.page,
    `await game.time.advance(7 * 86400);
     await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId));`,
    ctx,
  );
  await waitFor(gm.page, `${STATE} return record.mode === "undecided";`, ctx);
  const bastion = windowOf(player.page);
  await bastion.locator('[data-ib-tab="overview"]').click();
  const app = `foundry.applications.instances.get("${M}-bastion-" + arg.heroId)`;
  const width = await evaluate<number>(
    player.page,
    `const w = ${app}.position.width; ${app}.setPosition({ width: 747 }); return w;`,
    ctx,
  );
  const button = bastion.locator("[data-ib-turn='maintain']");
  await expect(button).toBeVisible();

  // Act: content spilling right counts in scrollWidth; spilling left, as
  // a centred button's does, doesn't, so the icon's place is checked too
  const fit = await button.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const icon = el.querySelector("i")?.getBoundingClientRect();
    return {
      overflow: el.scrollWidth - el.clientWidth,
      iconInside: !!icon && icon.left >= box.left && icon.right <= box.right,
    };
  });

  // Assert
  expect(fit).toEqual({ overflow: 0, iconInside: true });
  await evaluate(player.page, `${app}.setPosition({ width: ${width} });`, ctx);
});

test("the player maintains from the Overview tab", async () => {
  // Arrange: the new turn the last test began, still undecided
  await waitFor(gm.page, `${STATE} return record.mode === "undecided";`, ctx);
  const bastion = windowOf(player.page);
  await bastion.locator('[data-ib-tab="overview"]').click();

  // Act
  await bastion.locator("[data-ib-turn='maintain']").click();

  // Assert
  await waitFor(gm.page, `${STATE} return record.mode === "maintain";`, ctx);
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});
