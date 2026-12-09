// Order changes (docs/PLAN-PLAY-FIXES.md 6), end to end with a GM and a
// player in two browsers: the player cancels a paid craft from the
// facility's card and gets the coins back, takes Maintain back with Give
// orders instead, and can't cancel once the GM locks orders on the Turn
// Console; Unlock lets the player change orders again, and the GM cancels
// a locked order with or without a refund. "Players can change orders
// until a GM locks them" is on, as by default. Everything a test creates
// is named "E2E Orders" and deleted afterwards.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";

interface Ctx {
  heroId: string;
  heroUuid: string;
  smithyId: string;
  swordUuid: string;
  timing: unknown;
  orders: unknown;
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
  for (const w of foundry.applications.instances.values())
    if (w.id?.startsWith("${M}-")) await w.close();
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Orders"))) await a.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Orders"))) await i.delete();
`;

/** The hero, its bastion actor, the Smithy, its record and the ledger. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const smithy = hero.items.get(arg.smithyId);
  const ledger = Object.values(storage?.getFlag("${M}", "ledger") ?? {});
  const record = storage?.getFlag("${M}", "orderRecords")?.[arg.smithyId];
  const turn = storage?.getFlag("${M}", "turnRecord") ?? {};
`;

/** Crafts the sword in the Smithy through dnd5e's own use, as the player. */
const CRAFT = `
  const f = game.actors.get(arg.heroId).items.get(arg.smithyId);
  const a = f.system.activities.find((x) => x.type === "order" && x.order === "craft");
  return !!(await a.use({ costs: { days: 7, gold: 0 }, craft: { item: arg.swordUuid, quantity: 1 } },
    { configure: false }, {}));
`;

/** Moves world time on, so the next advance is a new bastion turn. */
const NEXT_TURN = `
  await game.time.advance(7 * 86400);
  await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId));
`;

const bastionWindow = (page: Page) =>
  page.locator(`#${M}-bastion-${ctx.heroId}`);

async function openTab(visitor: Visitor, tab: string) {
  await evaluate(
    visitor.page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, "${tab}");`,
    ctx,
  );
  const win = bastionWindow(visitor.page);
  await expect(win).toBeVisible({ timeout: 15_000 });
  await win.locator(`[data-ib-tab="${tab}"]`).click();
  return win;
}

const facilitiesPanel = (win: Locator) =>
  win.locator('[data-ib-panel="facilities"]');

const dialogNamed = (page: Page, text: string) =>
  page.locator("dialog.application").filter({ hasText: text }).last();

/** A craft issued by the player, paid at issue from the hero's coins. */
async function craft(): Promise<void> {
  expect(await evaluate<boolean>(player.page, CRAFT, ctx)).toBe(true);
  await waitFor(
    gm.page,
    `${STATE} return !!record && ledger.some((e) => e.id === record.entryId && e.status === "paid");`,
    ctx,
  );
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const timing = game.settings.get("${M}", "paymentTiming");
    const orders = game.settings.get("${M}", "changeOrders");
    await game.settings.set("${M}", "paymentTiming", "issue");
    await game.settings.set("${M}", "changeOrders", true);
    const config = game.settings.get("dnd5e", "bastionConfiguration");
    const plain = config.toObject?.() ?? config;
    if (!plain.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...plain, enabled: true });
    const playerId = game.users.getName("Player1").id;
    const sword = await Item.create({ name: "E2E Orders Sword", type: "weapon",
      ownership: { default: 2 }, system: { price: { value: 30, denomination: "gp" } } });
    const hero = await Actor.create({ name: "E2E Orders Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 100 } } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Orders Fighter", type: "class", system: { levels: 9 } }]);
    const [smithy] = await hero.createEmbeddedDocuments("Item", [
      { name: "E2E Orders Smithy", type: "facility", system: { type: { value: "special", subtype: "smithy" },
        order: "craft", building: { built: true }, size: "roomy" } },
    ]);
    return { heroId: hero.id, heroUuid: hero.uuid, smithyId: smithy.id, swordUuid: sword.uuid,
      timing, orders };`,
  );
  await waitFor(gm.page, `${STATE} return !!storage;`, ctx);
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `${CLEAN}
    await game.settings.set("${M}", "paymentTiming", arg.timing ?? "issue");
    await game.settings.set("${M}", "changeOrders", arg.orders ?? true);`,
    ctx,
  );
  await player.close();
  await gm.close();
});

test("the player cancels a paid craft from its card and gets the coins back", async () => {
  // Arrange
  await craft();
  const paidGp = await evaluate<number>(
    gm.page,
    `${STATE} return hero.system.currency.gp;`,
    ctx,
  );
  expect(paidGp).toBeLessThan(100);
  const win = await openTab(player, "facilities");
  await expect(win).toContainText("Open: you can cancel or change this order");

  // Act
  // The Overview's cards carry the same buttons, in a hidden panel.
  await facilitiesPanel(win)
    .locator(`[data-ib-order-cancel="${ctx.smithyId}"]`)
    .click();
  const ask = dialogNamed(
    player.page,
    "Cancel the order of E2E Orders Smithy?",
  );
  await expect(ask).toContainText("Nothing has been made yet.");
  await ask.locator("button[data-action='cancel']").click();

  // Assert: the coins back, the books and the room cleared, the card marked
  await waitFor(
    gm.page,
    `${STATE}
    const card = game.messages.contents.findLast((m) => m.type === "bastionOrder");
    return hero.system.currency.gp === 100 && !record && smithy.system.progress.order === ""
      && ledger.some((e) => e.facilityId === arg.smithyId && e.status === "refunded")
      && typeof card?.getFlag("${M}", "cancelled") === "string";`,
    ctx,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("the player takes Maintain back with Give orders instead", async () => {
  // Arrange: a fresh, undecided bastion turn; Maintain without a question
  await evaluate(gm.page, NEXT_TURN, ctx);
  await waitFor(gm.page, `${STATE} return turn.mode === "undecided";`, ctx);
  const win = await openTab(player, "overview");
  await win.locator("[data-ib-turn='maintain']").click();
  await waitFor(
    gm.page,
    `${STATE} return turn.mode === "maintain" && turn.eventRolled === false;`,
    ctx,
  );

  // Act
  await win.locator("[data-ib-turn='back']").click();

  // Assert
  await waitFor(gm.page, `${STATE} return turn.mode === "undecided";`, ctx);
  expect(player.errors).toEqual([]);
});

test("the player can't cancel once the GM locks orders on the Turn Console", async () => {
  // Arrange
  await craft();
  await evaluate(
    gm.page,
    `return game.modules.get("${M}").api.bastion.console();`,
  );
  const turnConsole = gm.page.locator(`#${M}-console`);
  await expect(turnConsole.locator("[data-ib-console='lock']")).toBeVisible({
    timeout: 15_000,
  });

  // Act
  await turnConsole.locator("[data-ib-console='lock']").click();

  // Assert: locked on the GM's client, no buttons for the player, and a
  // request sent anyway is refused
  await waitFor(
    gm.page,
    `${STATE} return typeof record?.lockedAt === "number";`,
    ctx,
  );
  const win = await openTab(player, "facilities");
  await expect(win).toContainText("Locked: it runs until it is done.");
  await expect(win.locator("[data-ib-order-cancel]")).toHaveCount(0);
  const answer = await evaluate<{ ok: boolean; code?: string }>(
    player.page,
    `return game.users.activeGM.query("${M}.request", { action: "orderChange",
      payload: { characterUuid: arg.heroUuid, how: "cancel", facilityId: arg.smithyId } },
      { timeout: 10000 });`,
    ctx,
  );
  expect(answer).toMatchObject({ ok: false, code: "locked" });
});

test("Unlock lets the player change orders again", async () => {
  // Arrange
  const turnConsole = gm.page.locator(`#${M}-console`);
  const row = turnConsole.locator(`details[data-ib-row="${ctx.heroUuid}"]`);
  if (!(await row.evaluate((el) => (el as HTMLDetailsElement).open)))
    await row.locator("summary").click();

  // Act
  await row.locator(`[data-ib-orders-unlock="${ctx.heroUuid}"]`).click();

  // Assert
  await waitFor(
    gm.page,
    // Unlock writes null, which the module reads as open.
    `${STATE} return !!record && typeof record.lockedAt !== "number";`,
    ctx,
  );
  const win = await openTab(player, "facilities");
  await expect(
    facilitiesPanel(win).locator(`[data-ib-order-change="${ctx.smithyId}"]`),
  ).toBeVisible();
});

test("the GM cancels a locked order from the console, keeping the money", async () => {
  // Arrange: locked again, then the GM's Cancel with the refund unticked
  const turnConsole = gm.page.locator(`#${M}-console`);
  await turnConsole.locator("[data-ib-console='lock']").click();
  await waitFor(
    gm.page,
    `${STATE} return typeof record?.lockedAt === "number";`,
    ctx,
  );
  const gold = await evaluate<number>(
    gm.page,
    `${STATE} return hero.system.currency.gp;`,
    ctx,
  );
  const row = turnConsole.locator(`details[data-ib-row="${ctx.heroUuid}"]`);
  if (!(await row.evaluate((el) => (el as HTMLDetailsElement).open)))
    await row.locator("summary").click();

  // Act
  await row.locator(`[data-ib-order-cancel="${ctx.smithyId}"]`).click();
  const ask = dialogNamed(gm.page, "Cancel the order of E2E Orders Smithy?");
  await ask.locator("input[name='refund']").uncheck();
  await ask.locator("button[data-action='cancel']").click();

  // Assert: the room cleared, the coins kept, the entry still paid
  await waitFor(
    gm.page,
    `${STATE} return !record && smithy.system.progress.order === ""
      && hero.system.currency.gp === arg.gold;`,
    { ...ctx, gold },
  );
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});
