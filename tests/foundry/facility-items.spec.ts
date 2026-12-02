// Facility items (docs/PLAN.md 8.12), end to end with a GM and a player,
// the DMG module left as it is: the GM makes the facility items from the
// module's settings button into a new "Bastion facilities" compendium;
// a player's Choose on dnd5e's Bastion tab finds the made Smithy in
// dnd5e's own picker and takes it; running the maker again makes
// nothing. No bastion turn is advanced. The spec refuses to start if a
// "Bastion facilities" compendium is already there, and deletes only the
// one it made; its character is named "E2E Facilities" and deleted.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, searchBrowser, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const PACK = "world.bastion-facilities";
const LABEL = "Bastion facilities";
const MAKER = `#${M}-facility-items`;
const SHEET = ".immersive-bastions-sheet";
/** How many facilities dnd5e lists: 29 special and 6 basic. */
const ALL = 35;

interface Ctx {
  heroId: string;
  heroUuid: string;
}

let gm: Visitor;
let player: Visitor;
let ctx: Ctx;
/** Set once the spec has seen that no such compendium was there. */
let ours = false;
let smithyUuid = "";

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
  for (const hero of game.actors.filter((a) => a.type === "character" && a.name.startsWith("E2E Facilities"))) {
    // Staff first: deleting the bastion makes the GM's client delete them.
    const bastionId = hero.getFlag("${M}", "bastionActor");
    const mine = game.actors.filter((a) => a.getFlag("${M}", "ownerUuid") === hero.uuid);
    for (const a of mine) if (a.id !== bastionId && game.actors.has(a.id)) await a.delete();
    if (game.actors.has(bastionId)) await game.actors.get(bastionId).delete();
    for (const f of game.folders.filter((f) => f.getFlag("${M}", "folderOf") === hero.uuid)) await f.delete();
    await hero.delete();
  }
`;

/** Whether a compendium of that id or that label is in the world. */
const PACK_THERE = `return !!game.packs.get("${PACK}")
  || game.packs.some((p) => p.metadata.label === "${LABEL}");`;

const closeMaker = (page: Page) =>
  evaluate(
    page,
    `await foundry.applications.instances.get("${M}-facility-items")?.close();`,
  );

interface Made {
  label: string;
  player: string;
  smithy: Record<string, unknown>;
}

/** The made compendium's name and players' access, and its Smithy. */
const readMade = (page: Page) =>
  evaluate<Made>(
    page,
    `const pack = game.packs.get("${PACK}");
     const docs = await pack.getDocuments();
     const smithy = docs.find((d) => d.system.type.subtype === "smithy");
     return { label: pack.metadata.label, player: pack.ownership.PLAYER,
       smithy: { uuid: smithy.uuid, name: smithy.name, level: smithy.system.level,
         size: smithy.system.size, order: smithy.system.order,
         hirelings: smithy.system.hirelings.max,
         made: smithy.getFlag("${M}", "madeFacility") === true,
         crafts: smithy.system.activities.some((a) => a.type === "order" && a.order === "craft") } };`,
  );

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  player = await joinWorld(browser, "Player1");
  if (await evaluate<boolean>(gm.page, PACK_THERE))
    throw new Error(
      `A "${LABEL}" compendium is already in the test world: not touching it`,
    );
  ours = true;
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({ name: "E2E Facilities Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 } });
    // dnd5e shows the Bastion tab from level 5.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Facilities Fighter", type: "class", system: { levels: 5 } }]);
    return { heroId: hero.id, heroUuid: hero.uuid };`,
  );
});

test.afterAll(async () => {
  if (ours)
    await evaluate(
      gm.page,
      `${CLEAN}
      await game.packs.get("${PACK}")?.deleteCompendium();`,
    );
  await player.close();
  await gm.close();
});

test("the GM makes every facility from the settings button, in a compendium players can see", async () => {
  // Arrange: the module's settings
  await evaluate(gm.page, `await game.settings.sheet.render({ force: true });`);
  const settings = gm.page.locator("#settings-config");
  await settings
    .locator(`button[data-group="categories"][data-tab="${M}"]`)
    .click();

  // Act: the button opens the maker, with every facility ticked
  await settings.locator(`button[data-key="${M}.facilityItemsMenu"]`).click();
  const maker = gm.page.locator(MAKER);
  await expect(maker.locator('input[name="make"]:checked')).toHaveCount(ALL, {
    timeout: 20_000,
  });
  await evaluate(gm.page, `await game.settings.sheet.close();`);
  await maker.locator('[data-ib-make="go"]').click();

  // Assert: the compendium, the items in it, and the window redrawn
  await waitFor(
    gm.page,
    `const pack = game.packs.get("${PACK}");
     return !!pack && (await pack.getIndex()).size === ${String(ALL)};`,
  );
  await expect(maker.locator('input[name="make"]')).toHaveCount(0);
  await expect(maker.locator(".ib-ledger-paid")).toHaveCount(ALL);
  await expect(maker.locator('[data-ib-make="go"]')).toBeDisabled();
  const made = await readMade(gm.page);
  smithyUuid = String(made.smithy.uuid);
  expect(made.label).toBe(LABEL);
  expect(made.player).toBe("OBSERVER");
  expect(made.smithy).toMatchObject({
    name: "Smithy",
    level: 5,
    size: "roomy",
    order: "craft",
    hirelings: 2,
    made: true,
    crafts: true,
  });
  expect(gm.errors).toEqual([]);
});

test("a player's Choose finds the made Smithy in dnd5e's picker and takes it", async () => {
  // Arrange: the player's sheet of the hero, on dnd5e's Bastion tab
  await evaluate(
    player.page,
    `const sheet = game.actors.get(arg.heroId).sheet;
     await sheet.render({ force: true });
     sheet.changeTab("bastion", "primary");`,
    ctx,
  );
  const choose = player.page.locator(
    `${SHEET} [data-action="findItem"][data-facility-type="special"]`,
  );
  await expect(choose).toBeVisible({ timeout: 15_000 });

  // Act: Choose, then the made Smithy among dnd5e's
  await choose.click();
  const browser = player.page.locator(".compendium-browser").last();
  await expect(browser).toBeVisible({ timeout: 20_000 });
  await searchBrowser(browser, "Smithy");
  const smithy = browser.locator(`li.item[data-uuid="${smithyUuid}"]`);
  await expect(smithy).toBeVisible({ timeout: 20_000 });
  await smithy.locator("dnd5e-checkbox[name='selected']").click();
  await browser.locator("button[type='submit']").click();

  // Assert: the hero has it, from the new compendium
  await waitFor(
    gm.page,
    `return game.actors.get(arg.heroId).items.some((i) => i.type === "facility"
       && i.system.type.subtype === "smithy"
       && i._stats.compendiumSource === arg.smithyUuid
       && i.getFlag("${M}", "madeFacility") === true);`,
    { ...ctx, smithyUuid },
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("running the maker again makes nothing", async () => {
  // Arrange
  await closeMaker(gm.page);

  // Act: the api opens it again
  const opened = await evaluate<boolean>(
    gm.page,
    `return game.modules.get("${M}").api.bastion.facilityItems();`,
  );

  // Assert: every facility checked as there, Make off, nothing more made
  expect(opened).toBe(true);
  const maker = gm.page.locator(MAKER);
  await expect(maker.locator(".ib-ledger-paid")).toHaveCount(ALL, {
    timeout: 20_000,
  });
  await expect(maker.locator('input[name="make"]')).toHaveCount(0);
  await expect(maker.locator('[data-ib-make="go"]')).toBeDisabled();
  expect(
    await evaluate<number>(
      gm.page,
      `return (await game.packs.get("${PACK}").getIndex()).size;`,
    ),
  ).toBe(ALL);
  await closeMaker(gm.page);
  expect(gm.errors).toEqual([]);
});
