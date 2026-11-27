// Paying while away and depositing into the bastion's purse, end to end:
// an away owner's order is paid from the purse only, and a player
// deposits coins from the Bastion tab once back home, but not while away.
// Everything a test creates is named "E2E Purse" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";

interface Ctx {
  heroId: string;
  heroUuid: string;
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
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Purse"))) await a.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Purse"))) await i.delete();
`;

/** The test hero and its bastion actor, through the module's pointer. */
const STORAGE = `
  const hero = game.actors.get(arg.heroId);
  const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
`;

const presence = (away: boolean) => `
  await game.modules.get("${M}").api.bastion.setPresence(arg.heroUuid,
    { away: ${String(away)}, canCommunicate: ${String(away)}, outOfCommission: false });
`;

/** Opens the hero's sheet on this page and waits for the purse panel. */
async function openSheet(page: Page): Promise<void> {
  await evaluate(
    page,
    `await game.actors.get(arg.heroId).sheet.render({ force: true });`,
    ctx,
  );
  await expect(page.locator(".immersive-bastions-purse").first()).toBeAttached({
    timeout: 15_000,
  });
}

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const sword = await Item.create({ name: "E2E Purse Sword", type: "weapon", system: { price: { value: 15, denomination: "gp" } } });
    const hero = await Actor.create({
      name: "E2E Purse Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 },
      system: { currency: { gp: 500 } },
    });
    // dnd5e shows the Bastion tab from level 5.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Purse Fighter", type: "class", system: { levels: 5 } }]);
    const [facility] = await hero.createEmbeddedDocuments("Item", [{
      name: "E2E Purse Smithy", type: "facility",
      system: { type: { value: "special", subtype: "smithy" }, order: "craft", building: { built: true }, size: "roomy" },
    }]);
    return { heroId: hero.id, heroUuid: hero.uuid, facilityId: facility.id, swordUuid: sword.uuid };
    `,
  );
  await waitFor(gm.page, `${STORAGE} return !!storage;`, ctx);
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("an owner away from the bastion pays from its purse only", async () => {
  // Arrange: away, but in touch by magic, so orders may still be given
  await evaluate(
    gm.page,
    `${STORAGE}
    await storage.update({ "system.currency.gp": 300 });
    ${presence(true)}`,
    ctx,
  );

  // Act
  const issued = await evaluate<boolean>(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
    const f = hero.items.get(arg.facilityId);
    const activity = f.system.activities.find((a) => a.type === "order" && a.order === "craft");
    return !!(await activity.use(
      { costs: { days: 7, gold: 50 }, craft: { item: arg.swordUuid, quantity: 1 } },
      { configure: false }, {}));`,
    ctx,
  );

  // Assert
  expect(issued).toBe(true);
  await waitFor(
    gm.page,
    `${STORAGE}
    const entries = Object.values(storage.getFlag("${M}", "ledger") ?? {});
    return hero.system.currency.gp === 500 && storage.system.currency.gp === 250
      && entries.some((e) => e.amountGp === 50 && e.status === "paid");`,
    ctx,
  );
});

test("a player can't deposit while away, and sees why", async () => {
  // Act
  await openSheet(player.page);

  // Assert
  const panel = await evaluate<{ note: boolean; form: boolean }>(
    player.page,
    `const purse = document.querySelector(".immersive-bastions-purse");
     return { note: !!purse.querySelector(".hint"), form: !!purse.querySelector("[data-ib-deposit]") };`,
  );
  expect(panel).toEqual({ note: true, form: false });
});

test("a player back home deposits coins from the Bastion tab", async () => {
  // Arrange
  await evaluate(gm.page, presence(false), ctx);
  await waitFor(
    player.page,
    `const hero = game.actors.get(arg.heroId);
     const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
     return storage?.isOwner === true && storage.getFlag("${M}", "presence")?.away === false;`,
    ctx,
  );
  await openSheet(player.page);

  // Act
  const clicked = await evaluate<boolean>(
    player.page,
    `const purse = document.querySelector(".immersive-bastions-purse");
     const gp = purse?.querySelector("[data-ib-deposit='gp']");
     const button = purse?.querySelector("[data-ib-deposit-submit]");
     if (!gp || !button) return false;
     gp.value = "40";
     button.click();
     return true;`,
  );

  // Assert
  expect(clicked).toBe(true);
  await waitFor(
    gm.page,
    `${STORAGE}
    return hero.system.currency.gp === 460 && storage.system.currency.gp === 290;`,
    ctx,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});
