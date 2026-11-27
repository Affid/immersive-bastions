// Recruit orders that bring someone in, end to end: the owning player
// recruits a creature for the Menagerie through dnd5e's own Compendium
// Browser, pays for it, and it joins when the order completes. Everything
// is named "E2E Recruit" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const BEAR = "Compendium.dnd5e.actors24.Actor.mmBrownBear00000";

interface Ctx {
  heroId: string;
  menagerieId: string;
}

let gm: Visitor;
let player: Visitor;
let ctx: Ctx;

function evaluate<T>(
  page: Page,
  script: string,
  arg: unknown = null,
): Promise<T> {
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
  for (const a of game.actors.filter((a) => a.name.includes("E2E Recruit") || a.getFlag("${M}", "role") === "creature")) await a.delete();
`;

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({
      name: "E2E Recruit Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 },
      system: { currency: { gp: 1500 } },
    });
    // dnd5e shows the Bastion tab from level 5; the War Room needs 17.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Recruit Fighter", type: "class", system: { levels: 17 } }]);
    const menagerie = (await fromUuid("Compendium.dnd-dungeon-masters-guide.bastions.Item.dmgMenagerie0000")).toObject();
    await hero.createEmbeddedDocuments("Item", [{ ...menagerie, name: "E2E Recruit Menagerie", system: { ...menagerie.system, building: { built: true } } }]);
    return { heroId: hero.id, menagerieId: hero.items.getName("E2E Recruit Menagerie").id };`,
  );
  // The bastion actor exists, and the Menagerie has its sixteen slots.
  await waitFor(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     return !!hero.getFlag("${M}", "bastionActor")
       && hero.items.get(arg.menagerieId).system.defenders.max === 16;`,
    ctx,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("the owner picks a creature in dnd5e's browser, pays, and it joins at completion", async () => {
  // Act: the recruit order opens dnd5e's Compendium Browser
  await evaluate(
    player.page,
    `const facility = game.actors.get(arg.heroId).items.get(arg.menagerieId);
     facility.system.activities.find((a) => a.type === "order" && a.order === "recruit").use();`,
    ctx,
  );
  const browser = player.page.locator(".compendium-browser").last();
  await expect(browser).toBeVisible({ timeout: 20_000 });
  await browser.locator("search input[name='name']").fill("Brown Bear");
  const bear = browser.locator(`li.item[data-uuid="${BEAR}"]`);
  await expect(bear).toBeVisible({ timeout: 20_000 });
  await bear.locator("dnd5e-checkbox[name='selected']").click();
  await browser.locator("button[type='submit']").click();

  // Act: the module's confirmation, with the price by challenge rating
  const confirm = player.page.locator("dialog.application").last();
  await expect(confirm).toContainText("1000 gp", { timeout: 20_000 });
  await confirm.locator("button[data-action='yes']").click();

  // Assert: issued and paid from the owner's coins
  await waitFor(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     const p = hero.items.get(arg.menagerieId).system.progress;
     return p.order === "recruit" && p.max === 7 && hero.system.currency.gp === 500;`,
    ctx,
  );

  // Act: the turn passes
  await evaluate(
    gm.page,
    `await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId), { duration: 7 });`,
    ctx,
  );

  // Assert: a Brown Bear of the owner's lives in the Menagerie
  await waitFor(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     const [uuid] = hero.items.get(arg.menagerieId).system.defenders.value;
     const bear = uuid ? fromUuidSync(uuid) : null;
     return bear?.name === "Brown Bear" && bear.getFlag("${M}", "role") === "creature"
       && bear.testUserPermission(game.users.getName("Player1"), "OWNER");`,
    ctx,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});
