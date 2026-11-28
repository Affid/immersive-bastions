// The week plan end to end: an order queued through dnd5e's own dialog
// while the room is busy, saved without being issued, then made to repeat
// and removed by the owning player. Everything a test creates is named
// "E2E Plan" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const PLAN = ".immersive-bastions-plan";

interface Ctx {
  heroId: string;
  facilityId: string;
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
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 15_000 })
    .toBe(true);
}

const CLEAN = `
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Plan"))) await a.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Plan"))) await i.delete();
`;

/** The hero, its bastion actor and the Smithy's plan, kept on the hero. */
const STORED = `
  const hero = game.actors.get(arg.heroId);
  const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const room = hero.getFlag("${M}", "weekPlan")?.[arg.facilityId];
`;

/** Opens the hero's sheet on its Bastion tab, on this page. */
async function openBastionTab(page: Page): Promise<void> {
  await evaluate(
    page,
    `const sheet = game.actors.get(arg.heroId).sheet;
     await sheet.render({ force: true });
     sheet.changeTab("bastion", "primary");`,
    ctx,
  );
  await expect(page.locator(PLAN).first()).toBeVisible({ timeout: 15_000 });
}

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const sword = await Item.create({ name: "E2E Plan Sword", type: "weapon", system: { price: { value: 20, denomination: "gp" } } });
    const hero = await Actor.create({
      name: "E2E Plan Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 },
    });
    // dnd5e shows the Bastion tab from level 5.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Plan Fighter", type: "class", system: { levels: 9 } }]);
    // Busy crafting: dnd5e wouldn't issue another craft order now.
    const [facility] = await hero.createEmbeddedDocuments("Item", [{
      name: "E2E Plan Smithy", type: "facility",
      system: { type: { value: "special", subtype: "smithy" }, order: "craft", building: { built: true }, size: "roomy",
        progress: { value: 2, max: 7, order: "craft", paid: true } },
    }]);
    return { heroId: hero.id, facilityId: facility.id, swordUuid: sword.uuid };`,
  );
  await waitFor(
    gm.page,
    `return !!game.actors.get(arg.heroId)?.getFlag("${M}", "bastionActor");`,
    ctx,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("an order is queued through dnd5e's own dialog while the room is busy", async () => {
  // Arrange
  const messagesBefore = await evaluate<number>(
    gm.page,
    `return game.messages.size;`,
  );
  await openBastionTab(gm.page);

  // Act: dnd5e's dialog opens, an item is chosen, and the order queued
  await gm.page.locator(`${PLAN} [data-ib-plan-queue]`).first().click();
  const dialog = gm.page.locator(".application.activity-usage").last();
  await expect(dialog).toContainText("Queue order: Craft", { timeout: 15_000 });
  await evaluate(
    gm.page,
    `const input = [...document.querySelectorAll(".application.activity-usage [name='craft.item']")].at(-1);
     input.value = arg.swordUuid;
     input.dispatchEvent(new Event("change", { bubbles: true }));`,
    ctx,
  );
  await expect(dialog).toContainText("E2E Plan Sword", { timeout: 15_000 });
  await dialog.locator("[data-action='use']").click();

  // Assert: saved in the plan, and nothing issued
  await waitFor(
    gm.page,
    `${STORED}
    const [entry] = room?.queue ?? [];
    return entry?.order === "craft" && entry.config.craft.item === arg.swordUuid
      && entry.config.costs.gold > 0 && entry.label === "Craft: E2E Plan Sword";`,
    ctx,
  );
  const issued = await evaluate<{
    progress: unknown;
    ledger: unknown;
    messages: number;
  }>(
    gm.page,
    `${STORED}
    const p = hero.items.get(arg.facilityId).system.progress;
    return { progress: { value: p.value, max: p.max, order: p.order },
      ledger: storage.getFlag("${M}", "ledger") ?? null, messages: game.messages.size };`,
    ctx,
  );
  expect(issued).toEqual({
    progress: { value: 2, max: 7, order: "craft" },
    ledger: null,
    messages: messagesBefore,
  });
  await expect(gm.page.locator(PLAN).first()).toContainText(
    "Craft: E2E Plan Sword",
  );
  expect(gm.errors).toEqual([]);
});

test("the owning player makes the order repeat, then removes it", async () => {
  // Arrange
  await openBastionTab(player.page);
  const plan = player.page.locator(PLAN).first();

  // Act: repeat every week
  await plan.locator("[data-ib-plan-action='repeat']").first().click();

  // Assert
  await waitFor(
    gm.page,
    `${STORED} return room?.queue.length === 0 && room.repeat.length === 1;`,
    ctx,
  );
  await expect(plan).toContainText("Every week:");

  // Act: remove it
  await plan.locator("[data-ib-plan-action='remove']").first().click();

  // Assert
  await waitFor(gm.page, `${STORED} return room === undefined;`, ctx);
  await expect(plan).toContainText("Nothing queued.");
  expect(player.errors).toEqual([]);
});
