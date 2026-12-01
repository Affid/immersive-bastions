// A bastion you can learn as you play (docs/PLAN.md 8.9), end to end with
// a GM and a player: a fresh level 5 character's Bastion tab shows the
// start steps with dnd5e's own picker; "How bastions work" opens the
// guide; once it has a facility, the new actors are filed in its folder
// under "Bastions", the overview's next step offers the idle facility's
// orders in dnd5e's own dialog, and a facility's tile opens the
// Bastion window at its card. No bastion turn is advanced. Everything
// is named "E2E UX" and deleted.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const SHEET = ".immersive-bastions-sheet";

interface Ctx {
  heroId: string;
  heroUuid: string;
}

let gm: Visitor;
let player: Visitor;
let ctx: Ctx;
let smithyId = "";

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

/** The hero, the module's actors for it and its folder. */
const CLEAN = `
  for (const hero of game.actors.filter((a) => a.type === "character" && a.name.startsWith("E2E UX"))) {
    // Staff first: deleting the bastion makes the GM's client delete them.
    const bastionId = hero.getFlag("${M}", "bastionActor");
    const mine = game.actors.filter((a) => a.getFlag("${M}", "ownerUuid") === hero.uuid);
    for (const a of mine) if (a.id !== bastionId && game.actors.has(a.id)) await a.delete();
    if (game.actors.has(bastionId)) await game.actors.get(bastionId).delete();
    for (const f of game.folders.filter((f) => f.getFlag("${M}", "folderOf") === hero.uuid)) await f.delete();
    await hero.delete();
  }
`;

const windowOf = (page: Page) => page.locator(`#${M}-bastion-${ctx.heroId}`);

/** The player's sheet of the hero, on dnd5e's Bastion tab. */
async function showBastionTab(page: Page): Promise<void> {
  await evaluate(
    page,
    `const sheet = game.actors.get(arg.heroId).sheet;
     await sheet.render({ force: true });
     sheet.changeTab("bastion", "primary");`,
    ctx,
  );
  await expect(page.locator(`${SHEET} .ib-card`).first()).toBeVisible({
    timeout: 15_000,
  });
}

async function closeWindow(page: Page): Promise<void> {
  await evaluate(
    page,
    `await foundry.applications.instances.get("${M}-bastion-" + arg.heroId)?.close();`,
    ctx,
  );
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({ name: "E2E UX Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 } });
    // dnd5e shows the Bastion tab from level 5.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E UX Fighter", type: "class", system: { levels: 5 } }]);
    return { heroId: hero.id, heroUuid: hero.uuid };`,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("a fresh level 5 character sees the start steps, with dnd5e's own picker", async () => {
  // Act
  await showBastionTab(player.page);

  // Assert
  const sheet = player.page.locator(SHEET);
  await expect(sheet.locator(".ib-steps li")).toHaveCount(3);
  await expect(
    sheet.locator('[data-action="findItem"][data-facility-type="basic"]'),
  ).toBeVisible();
  await expect(
    sheet.locator('[data-action="findItem"][data-facility-type="special"]'),
  ).toBeVisible();
  await expect(sheet.locator("[data-ib-open-bastion]")).toBeDisabled();
  await expect(sheet.locator("[data-ib-open-guide]")).toBeVisible();
  expect(player.errors).toEqual([]);
});

test("How bastions work opens the Bastion window's guide", async () => {
  // Act
  await player.page.locator(`${SHEET} [data-ib-open-guide]`).click();

  // Assert
  const bastion = windowOf(player.page);
  await expect(bastion.locator('[data-ib-panel="guide"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(bastion.locator('[data-ib-tab="guide"]')).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(bastion.locator("[data-ib-guide-sec]")).toHaveCount(7);
  await closeWindow(player.page);
  expect(player.errors).toEqual([]);
});

test("with a facility, the new actors are filed in the character's folder under Bastions", async () => {
  // Act: the GM gives the hero a Smithy from the DMG module, no order yet
  smithyId = await evaluate<string>(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     const pack = game.packs.get("dnd-dungeon-masters-guide.bastions");
     const entry = (await pack.getIndex()).find((i) => i.name === "Smithy");
     const item = (await pack.getDocument(entry._id)).toObject();
     const [smithy] = await hero.createEmbeddedDocuments("Item", [{ ...item, name: "E2E UX Smithy",
       system: { ...item.system, building: { built: true } } }]);
     return smithy.id;`,
    ctx,
  );
  await waitFor(
    gm.page,
    `return !!game.actors.get(arg.heroId).getFlag("${M}", "bastionActor");`,
    ctx,
  );

  // Assert
  const filed = await evaluate<{ count: number; inFolder: boolean }>(
    gm.page,
    `const mine = game.actors.filter((a) => a.getFlag("${M}", "ownerUuid") === arg.heroUuid);
     const folder = game.folders.find((f) => f.getFlag("${M}", "folderOf") === arg.heroUuid);
     const root = folder?.folder;
     return { count: mine.length,
       inFolder: !!folder && root?.getFlag("${M}", "bastionsRoot") === true
         && mine.every((a) => a.folder?.id === folder.id) };`,
    ctx,
  );
  expect(filed.count).toBeGreaterThan(0);
  expect(filed.inFolder).toBe(true);
});

test("the overview's next step offers the idle facility's orders in dnd5e's own dialog", async () => {
  // Arrange
  await showBastionTab(player.page);
  const step = player.page.locator(
    `${SHEET} .ib-overview [data-ib-step-order="${smithyId}"]`,
  );
  await expect(step).toBeVisible({ timeout: 15_000 });

  // Act
  await step.click();

  // Assert: dnd5e's choice of that facility's orders
  const dialog = player.page.locator(".application.activity-choice").last();
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(dialog).toContainText("E2E UX Smithy");
  await expect(
    dialog.locator("button").filter({ hasText: "Craft" }),
  ).not.toHaveCount(0);
  await evaluate(
    player.page,
    `for (const app of [...foundry.applications.instances.values()])
       if (app.element?.classList?.contains("activity-choice")) await app.close();`,
  );
  expect(player.errors).toEqual([]);
});

test("a facility's tile opens the Bastion window at its card", async () => {
  // Act
  await player.page
    .locator(`${SHEET} .ib-overview [data-ib-tile="${smithyId}"]`)
    .click();

  // Assert
  const bastion = windowOf(player.page);
  await expect(bastion.locator('[data-ib-panel="facilities"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    bastion.locator(
      `[data-ib-room-card="${smithyId}"] [data-ib-room-sheet="${smithyId}"]`,
    ),
  ).toBeFocused();
  await closeWindow(player.page);
  expect(player.errors).toEqual([]);
});
