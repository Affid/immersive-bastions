// The GM's Turn Console, end to end: it opens from its button and from
// the api, shows what the next turn does to known rooms, follows changes,
// and stays closed to players. Everything a test creates is named
// "E2E Console" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const WINDOW = `#${M}-console`;
const BUTTON = `#${M}-console-button`;

interface Ctx {
  heroId: string;
  heroUuid: string;
  libraryId: string;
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

const CLEAN = `
  for (const w of Object.values(ui.windows ?? {})) if (w.id === "${M}-console") await w.close();
  for (const a of foundry.applications.instances.values()) if (a.id === "${M}-console") await a.close();
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Console"))) await a.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Console"))) await i.delete();
`;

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
    await hero.createEmbeddedDocuments("Item", [
      { name: "E2E Console Library", type: "facility",
        system: { type: { value: "special", subtype: "library" }, building: { built: true }, size: "roomy",
          progress: { value: 0, max: 14, order: "research" } } },
      { name: "E2E Console Smithy", type: "facility",
        system: { type: { value: "special", subtype: "smithy" }, building: { built: true }, size: "roomy",
          progress: { value: 0, max: 7, order: "craft" }, craft: { item: sword.uuid, quantity: 2 } } },
    ]);
    const library = hero.items.getName("E2E Console Library");
    return { heroId: hero.id, heroUuid: hero.uuid, libraryId: library.id };`,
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
  await evaluate(gm.page, CLEAN);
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
    "Research: 7 day(s) left after this bastion turn.",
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
