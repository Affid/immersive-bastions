// The GM's Turn Console, end to end: it opens from its button, the Actors
// directory and the api, shows the setup checklist and what the next turn
// does to known rooms, follows changes, and stays closed to players.
// Everything a test creates is named "E2E Console" and deleted afterwards;
// the module's settings it changes (setupDone, confirmEvents) are put back.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const WINDOW = `#${M}-console`;
const BUTTON = `#${M}-console-button`;
const DIRECTORY_BUTTON = `#actors .${M}-directory-button`;

interface Ctx {
  heroId: string;
  heroUuid: string;
  libraryId: string;
  starterId: string;
  starterUuid: string;
  /** The module's settings as the test found them. */
  was: { setupDone: boolean; confirmEvents: boolean };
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

const CLOSE = `
  for (const w of Object.values(ui.windows ?? {})) if (w.id === "${M}-console") await w.close();
  for (const a of foundry.applications.instances.values()) if (a.id === "${M}-console") await a.close();`;

const CLEAN = `${CLOSE}
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Console"))) await a.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Console"))) await i.delete();
`;

/** One of the module's settings, as the GM's client reads it. */
function setting(key: string): Promise<unknown> {
  return evaluate(gm.page, `return game.settings.get("${M}", arg);`, key);
}

/** dnd5e's Bastion configuration window is open on the GM's client. */
const BASTION_CONFIG = `
  const type = game.settings.menus.get("dnd5e.bastionConfiguration").type;
  const open = [...foundry.applications.instances.values(), ...Object.values(ui.windows ?? {})]
    .filter((a) => a instanceof type && a.rendered);`;

/** The hero's row in the console, as text. */
function heroRow(page: Page) {
  return page.locator(`${WINDOW} details[data-ib-row="${ctx.heroUuid}"]`);
}

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const config = game.settings.get("dnd5e", "bastionConfiguration");
    const plain = config.toObject?.() ?? config;
    if (!plain.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...plain, enabled: true });
    const sword = await Item.create({ name: "E2E Console Sword", type: "weapon" });
    const hero = await Actor.create({ name: "E2E Console Hero", type: "character" });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Console Fighter", type: "class", system: { levels: 5 } }]);
    // Foundry may return created items in any order: found by name below.
    // A day done each: an order with none done is created idle (PLAN.md 13, item 294).
    await hero.createEmbeddedDocuments("Item", [
      { name: "E2E Console Library", type: "facility",
        system: { type: { value: "special", subtype: "library" }, building: { built: true }, size: "roomy",
          progress: { value: 1, max: 14, order: "research" } } },
      { name: "E2E Console Smithy", type: "facility",
        system: { type: { value: "special", subtype: "smithy" }, building: { built: true }, size: "roomy",
          progress: { value: 1, max: 7, order: "craft" }, craft: { item: sword.uuid, quantity: 2 } } },
    ]);
    const library = hero.items.getName("E2E Console Library");
    // Level enough for a bastion, no facility yet.
    const starter = await Actor.create({ name: "E2E Console Starter", type: "character" });
    await starter.createEmbeddedDocuments("Item", [{ name: "E2E Console Rogue", type: "class", system: { levels: 5 } }]);
    const was = { setupDone: game.settings.get("${M}", "setupDone"), confirmEvents: game.settings.get("${M}", "confirmEvents") };
    await game.settings.set("${M}", "setupDone", false);
    return { heroId: hero.id, heroUuid: hero.uuid, libraryId: library.id,
      starterId: starter.id, starterUuid: starter.uuid, was };`,
  );
  await expect
    .poll(
      () =>
        evaluate<boolean>(
          gm.page,
          `return !!game.actors.get(arg.heroId)?.getFlag("${M}", "bastionActor");`,
          ctx,
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `${CLEAN}
    await game.settings.set("${M}", "setupDone", arg.setupDone);
    await game.settings.set("${M}", "confirmEvents", arg.confirmEvents);`,
    ctx.was,
  );
  await player.close();
  await gm.close();
});

test("the GM's button opens the console with a known forecast", async () => {
  // Act
  await gm.page.locator(BUTTON).click();

  // Assert
  const row = heroRow(gm.page);
  await expect(row).toBeAttached({ timeout: 15_000 });
  await row.locator("summary").click();
  await expect(row).toContainText("No orders yet");
  await expect(row).toContainText(
    "When the bastion turn ends: Maintain, and the Bastion Event is rolled.",
  );
  await expect(row).toContainText(
    "Research: 6 day(s) left after this bastion turn.",
  );
  await expect(row).toContainText("Craft completes: 2 × E2E Console Sword.");
});

test("the console follows a change within a second or so", async () => {
  // Act: the library's research is almost done
  await evaluate(
    gm.page,
    `await game.actors.get(arg.heroId).items.get(arg.libraryId)
       .update({ "system.progress.value": 10 });`,
    ctx,
  );

  // Assert: the row stays open and shows the new forecast
  const row = heroRow(gm.page);
  await expect(row).toContainText("Research completes.", { timeout: 5_000 });
  await expect(row).toHaveAttribute("open", "");
  expect(gm.errors).toEqual([]);
});

test("the api opens it for the GM only, and players get no button", async () => {
  // Act
  const opened = {
    gm: await evaluate<boolean>(
      gm.page,
      `return game.modules.get("${M}").api.bastion.console();`,
    ),
    player: await evaluate<boolean>(
      player.page,
      `return game.modules.get("${M}").api.bastion.console();`,
    ),
  };

  // Assert
  expect(opened).toEqual({ gm: true, player: false });
  await expect(player.page.locator(WINDOW)).toHaveCount(0);
  await expect(player.page.locator(BUTTON)).toHaveCount(0);
  expect(player.errors).toEqual([]);
});

test("the setup checklist shows each line's state and opens dnd5e's window", async () => {
  // Act
  await evaluate(
    gm.page,
    `return game.modules.get("${M}").api.bastion.console();`,
  );

  // Assert: a line's state as a word, the steps open while setting up
  const setup = gm.page.locator(`${WINDOW} .ib-setup`);
  const bastions = setup
    .locator("li")
    .filter({ hasText: "Bastions are on in dnd5e." });
  await expect(bastions).toHaveClass("ib-ready");
  await expect(bastions.locator("strong")).toHaveText("Ready");
  await expect(setup.locator("li")).toHaveCount(5);
  await expect(
    gm.page.locator(`${WINDOW} details[data-ib-how]`),
  ).toHaveAttribute("open", "");

  // Act: its fix opens dnd5e's own window
  await bastions.getByRole("button", { name: "Configure Bastions" }).click();

  // Assert
  await expect
    .poll(() =>
      evaluate<number>(gm.page, `${BASTION_CONFIG} return open.length;`),
    )
    .toBe(1);
  await evaluate(
    gm.page,
    `${BASTION_CONFIG} for (const a of open) await a.close();`,
  );
});

test("Confirm event effects is turned off and on from its line", async () => {
  // Arrange
  await evaluate(
    gm.page,
    `await game.settings.set("${M}", "confirmEvents", true);`,
  );
  const line = gm.page
    .locator(`${WINDOW} .ib-setup li`)
    .filter({ hasText: /Events (that change a bastion|apply as soon)/ });
  await expect(line).toContainText("wait for your Apply or Dismiss");

  // Act
  await line.getByRole("button", { name: "Turn off" }).click();

  // Assert
  await expect(line).toContainText("Events apply as soon as they are rolled.");
  expect(await setting("confirmEvents")).toBe(false);

  // Act: and back on
  await line.getByRole("button", { name: "Turn on" }).click();

  // Assert
  await expect(line).toContainText("wait for your Apply or Dismiss");
  expect(await setting("confirmEvents")).toBe(true);
});

test("a row's badges say what waits, and a character who could start is named", async () => {
  // Arrange: the hero is away
  await evaluate(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
    const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor"));
    await bastion.setFlag("${M}", "presence.away", true);`,
    ctx,
  );

  // Assert: the badges in the row's head
  const badges = heroRow(gm.page).locator("summary .ib-badge");
  await expect(badges.filter({ hasText: "Away" })).toHaveCount(1);
  await expect(badges.filter({ hasText: "No orders yet" })).toHaveClass(
    /ib-st-idle/,
  );

  // Act: the starter's name opens its sheet on dnd5e's Bastion tab
  const starter = gm.page.locator(
    `${WINDOW} [data-ib-sheet="${ctx.starterUuid}"]`,
  );
  await expect(starter).toHaveText("E2E Console Starter");
  await expect(
    gm.page.locator(`${WINDOW} [data-ib-sheet="${ctx.heroUuid}"]`),
  ).toHaveCount(0);
  await starter.click();

  // Assert
  await expect
    .poll(() =>
      evaluate<unknown>(
        gm.page,
        `const sheet = game.actors.get(arg).sheet;
        return sheet.rendered ? sheet.tabGroups.primary : null;`,
        ctx.starterId,
      ),
    )
    .toBe("bastion");
  await evaluate(
    gm.page,
    `await game.actors.get(arg).sheet.close();`,
    ctx.starterId,
  );
});

test("Done hides the checklist and folds the steps; Setup brings it back", async () => {
  // Arrange
  const setup = gm.page.locator(`${WINDOW} .ib-setup`);
  const how = gm.page.locator(`${WINDOW} details[data-ib-how]`);
  await expect(setup).toBeVisible();

  // Act
  await setup.locator("[data-ib-setup='finish']").click();

  // Assert
  await expect(setup).toHaveCount(0);
  await expect(how).not.toHaveAttribute("open");
  await expect.poll(() => setting("setupDone")).toBe(true);

  // Act: Setup shows it again without undoing Done
  await gm.page.locator(`${WINDOW} [data-ib-console='setup']`).click();

  // Assert
  await expect(setup.locator("li")).toHaveCount(5);
  expect(await setting("setupDone")).toBe(true);
});

test("the Actors directory has a Bastions button for the GM only", async () => {
  // Arrange: the console closed, the Actors tab shown
  const show = `ui.sidebar.expand(); ui.sidebar.changeTab("actors", "primary");`;
  await evaluate(gm.page, `${CLOSE} ${show}`);
  await evaluate(player.page, show);
  await expect(gm.page.locator(WINDOW)).toHaveCount(0);

  // Act
  await gm.page.locator(DIRECTORY_BUTTON).click();

  // Assert
  await expect(gm.page.locator(WINDOW)).toBeVisible();
  await expect(gm.page.locator(DIRECTORY_BUTTON)).toHaveText("Bastions");
  await expect(player.page.locator("#actors")).toBeAttached();
  await expect(player.page.locator(DIRECTORY_BUTTON)).toHaveCount(0);
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});
