// Bastion Events that wait for the owner's answer, end to end with a GM
// and a player in two browsers, without the DMG module's table (the
// module's own d100): an Extraordinary Opportunity paid from its card
// rolls again, declined costs nothing, left open lapses at the next turn's
// end; defenders ticked for a Request for Aid earn the reward or lose one
// of theirs; a Magical Discovery picked in dnd5e's browser lands in
// storage, as a potion or a scroll; Empower at a Meditation Chamber lets
// the player pick one of two events; an unpaid bribe shuts its room; an
// owner away and out of touch is refused while the GM answers; a run stops
// for a choice. Everything is named "E2E Events" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, searchBrowser, type Visitor } from "./world.ts";

const M = "immersive-bastions";
/** A d100 draw u gives ceil((1 - u) * 100). */
const OPPORTUNITY = 0.395; // 61
const DISCOVERY = 0.185; // 82
const AID = 0.055; // 95
const CRIMINAL = 0.425; // 58
const HIGHEST = 0.001;
const ONES = 0.999;

interface Ctx {
  heroId: string;
  heroUuid: string;
  barrackId: string;
  chamberId: string;
  table: unknown;
  confirm: unknown;
}

let gm: Visitor;
let player: Visitor;
let ctx: Ctx;

function evaluate<T>(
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
  arg: unknown = ctx,
): Promise<void> {
  await expect
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 20_000 })
    .toBe(true);
}

const RESTORE_DICE = `if (globalThis.__e2eUniform) CONFIG.Dice.randomUniform = globalThis.__e2eUniform;`;

const CLEAN = `
  ${RESTORE_DICE}
  for (const a of [...foundry.applications.instances.values()])
    if (a.id?.startsWith("${M}-")) await a.close();
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E Events")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.includes("E2E Events") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
`;

/** The hero, its rooms, its bastion actor, the ledger and open choices. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const barrack = hero.items.get(arg.barrackId);
  const chamber = hero.items.get(arg.chamberId);
  const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const ledger = Object.values(bastion?.getFlag("${M}", "ledger") ?? {});
  const choices = Object.values(bastion?.getFlag("${M}", "eventChoices") ?? {});
  const purse = bastion?.system.currency.gp ?? 0;
  const cards = game.messages.contents.filter((m) => m.getFlag("${M}", "actorUuid") === hero.uuid);
  const last = cards.at(-1);
`;

/** Fixes every die on the GM's page; past the list, every die rolls a 1. */
const fixDice = (values: readonly number[]): Promise<void> =>
  evaluate(
    gm.page,
    `globalThis.__e2eUniform ??= CONFIG.Dice.randomUniform;
    const queue = [...arg];
    CONFIG.Dice.randomUniform = () => queue.shift() ?? ${ONES};`,
    values,
  );

/** Rolls the hero's event on the GM's client with these dice. */
async function rollEvent(dice: readonly number[]): Promise<void> {
  await fixDice(dice);
  await evaluate(
    gm.page,
    `await game.modules.get("${M}").api.bastion.rollEvent(arg.heroUuid);`,
    ctx,
  );
}

/** Clicks a button of the hero's latest card, on a page. */
const pressOnCard = (page: Page, selector: string): Promise<void> =>
  waitFor(
    page,
    `${STATE}
    const button = document.querySelector(
      \`#chat [data-message-id="\${last?.id}"] ${selector}\`);
    button?.click();
    return !!button;`,
  );

/** A new bastion turn ends for the hero; its own event, if any, is calm. */
const endTurn = async (): Promise<void> => {
  await fixDice([]);
  await evaluate(
    gm.page,
    `await game.time.advance(7 * 86400);
    await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId));`,
    ctx,
  );
};

const dialogNamed = (page: Page, text: string) =>
  page.locator("dialog.application").filter({ hasText: text }).last();

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const table = game.settings.get("${M}", "eventTable");
    const confirm = game.settings.get("${M}", "confirmEvents");
    await game.settings.set("${M}", "eventTable", "");
    // Events apply at once here; event-confirm.spec.ts holds them.
    await game.settings.set("${M}", "confirmEvents", false);
    const config = game.settings.get("dnd5e", "bastionConfiguration");
    const plain = config.toObject?.() ?? config;
    if (!plain.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...plain, enabled: true });
    const playerId = game.users.getName("Player1").id;
    const guard = await Actor.create({ name: "E2E Events Guard", type: "npc" });
    const hero = await Actor.create({ name: "E2E Events Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 600 } } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Events Fighter", type: "class", system: { levels: 13 } }]);
    // By name: Foundry doesn't promise the created items' order (it
    // returned the Chamber first now and then, docs/PLAN.md 13, item 292).
    const created = await hero.createEmbeddedDocuments("Item", [
      { name: "E2E Events Barrack", type: "facility", system: {
        type: { value: "special", subtype: "barrack" }, building: { built: true }, size: "roomy",
        defenders: { value: [guard.uuid, guard.uuid, guard.uuid], max: 12 }, hirelings: { value: [], max: 1 } } },
      { name: "E2E Events Chamber", type: "facility", system: {
        type: { value: "special", subtype: "meditationChamber" }, building: { built: true },
        size: "cramped", order: "empower", hirelings: { value: [], max: 1 } } },
    ]);
    const barrack = created.find((i) => i.name === "E2E Events Barrack");
    const chamber = created.find((i) => i.name === "E2E Events Chamber");
    return { heroId: hero.id, heroUuid: hero.uuid, barrackId: barrack.id, chamberId: chamber.id, table, confirm };`,
  );
  // Auto-staffing hires for both rooms.
  await waitFor(
    gm.page,
    `${STATE} return !!bastion && barrack.system.hirelings.value.length === 1
      && chamber.system.hirelings.value.length === 1;`,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `${CLEAN}
    await game.settings.set("${M}", "eventTable", arg.table);
    await game.settings.set("${M}", "confirmEvents", arg.confirm);`,
    ctx,
  );
  await player.close();
  await gm.close();
});

test("an opportunity paid from its card through the GM rolls another event", async () => {
  // Arrange
  await rollEvent([OPPORTUNITY]);
  await waitFor(player.page, `${STATE} return choices.length === 1;`);

  // Act: the player pays; the new roll is a 1, all is well
  await pressOnCard(player.page, `[data-ib-action="pay"]`);

  // Assert
  await waitFor(
    gm.page,
    `${STATE}
    const entry = ledger.find((e) => e.source === "event");
    return entry?.status === "paid" && choices.length === 0
      && hero.system.currency.gp === 100
      && last?.getFlag("${M}", "event") === "all-is-well";`,
  );
  expect(player.errors).toEqual([]);
});

test("an opportunity declined from its card costs nothing", async () => {
  // Arrange
  await rollEvent([OPPORTUNITY]);
  await waitFor(player.page, `${STATE} return choices.length === 1;`);

  // Act
  await pressOnCard(player.page, `[data-ib-choice="decline"]`);

  // Assert
  await waitFor(
    gm.page,
    `${STATE}
    return choices.length === 0 && hero.system.currency.gp === 100
      && ledger.some((e) => e.source === "event" && e.status === "declined");`,
  );
});

test("an opportunity left unanswered lapses at the end of the next turn", async () => {
  // Arrange
  await rollEvent([OPPORTUNITY]);
  await waitFor(gm.page, `${STATE} return choices.length === 1;`);

  // Act: the turn it came in ends, then the next one
  await endTurn();
  const after = await evaluate<number>(
    gm.page,
    `${STATE} return choices.length;`,
    ctx,
  );
  await endTurn();

  // Assert
  expect(after).toBe(1);
  await waitFor(
    gm.page,
    `${STATE}
    return choices.length === 0 && cards.some((m) => m.getFlag("${M}", "card") === "lapse")
      && ledger.filter((e) => e.source === "event" && e.status === "declined").length === 2;`,
  );
});

test("defenders ticked for a Request for Aid earn the full reward on high dice", async () => {
  // Arrange
  await rollEvent([AID]);
  await waitFor(player.page, `${STATE} return choices.length === 1;`);
  const before = await evaluate<number>(gm.page, `${STATE} return purse;`, ctx);

  // Act: the player ticks two defenders; they roll 6 and 6, the reward 3
  await pressOnCard(player.page, `[data-ib-choice="send"]`);
  const dialog = dialogNamed(player.page, "Defenders to send");
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  const boxes = dialog.locator("input[name='defender']");
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await fixDice([HIGHEST, HIGHEST, 0.5]);
  await dialog.locator("button[data-action='ok']").click();

  // Assert
  await waitFor(
    gm.page,
    `${STATE}
    return choices.length === 0 && purse === ${String(before)} + 300
      && barrack.system.defenders.value.length === 3;`,
  );
});

test("low dice halve the reward and one defender sent dies", async () => {
  // Arrange
  await rollEvent([AID]);
  await waitFor(player.page, `${STATE} return choices.length === 1;`);
  const before = await evaluate<number>(gm.page, `${STATE} return purse;`, ctx);

  // Act: two defenders roll 1 and 1; the reward die is a 1
  await pressOnCard(player.page, `[data-ib-choice="send"]`);
  const dialog = dialogNamed(player.page, "Defenders to send");
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  const boxes = dialog.locator("input[name='defender']");
  await boxes.nth(1).check();
  await boxes.nth(2).check();
  await fixDice([]);
  await dialog.locator("button[data-action='ok']").click();

  // Assert
  await waitFor(
    gm.page,
    `${STATE}
    return choices.length === 0 && purse === ${String(before)} + 50
      && barrack.system.defenders.value.length === 2;`,
  );
});

test("a Magical Discovery: the player picks an Uncommon potion in dnd5e's browser", async () => {
  // Arrange
  const potion = await evaluate<string>(
    gm.page,
    `const index = await game.packs.get("dnd5e.equipment24").getIndex();
    return index.find((e) => e.name === "Potion of Growth")?.uuid ?? "";`,
  );
  await rollEvent([DISCOVERY]);
  await waitFor(player.page, `${STATE} return choices.length === 1;`);

  // Act
  await pressOnCard(player.page, `[data-ib-choice="potion"]`);
  const browser = player.page.locator(".compendium-browser").last();
  await expect(browser).toBeVisible({ timeout: 20_000 });
  await searchBrowser(browser, "Growth");
  const item = browser.locator(`li.item[data-uuid="${potion}"]`);
  await expect(item).toBeVisible({ timeout: 20_000 });
  await item.locator("dnd5e-checkbox[name='selected']").click();
  await browser.locator("button[type='submit']").click();
  await dialogNamed(player.page, "Potion of Growth")
    .locator("button[data-action='yes']")
    .click();

  // Assert: in the general storage, the choice gone
  await waitFor(
    gm.page,
    `${STATE}
    const general = bastion.items.find((i) => i.getFlag("${M}", "general"));
    const found = bastion.items.find((i) => i.name === "Potion of Growth");
    return choices.length === 0 && !!general && found?.system.container === general.id;`,
  );
});

test("a Magical Discovery: a spell scroll made by dnd5e from a level 2 spell", async () => {
  // Arrange
  const spell = await evaluate<string>(
    gm.page,
    `const index = await game.packs.get("dnd5e.spells24").getIndex();
    return index.find((e) => e.name === "Misty Step")?.uuid ?? "";`,
  );
  await rollEvent([DISCOVERY]);
  await waitFor(player.page, `${STATE} return choices.length === 1;`);

  // Act
  await pressOnCard(player.page, `[data-ib-choice="scroll"]`);
  const browser = player.page.locator(".compendium-browser").last();
  await expect(browser).toBeVisible({ timeout: 20_000 });
  await searchBrowser(browser, "Misty Step");
  const item = browser.locator(`li.item[data-uuid="${spell}"]`);
  await expect(item).toBeVisible({ timeout: 20_000 });
  await item.locator("dnd5e-checkbox[name='selected']").click();
  await browser.locator("button[type='submit']").click();
  await dialogNamed(player.page, "Misty Step")
    .locator("button[data-action='yes']")
    .click();

  // Assert
  await waitFor(
    gm.page,
    `${STATE}
    const scroll = bastion.items.find((i) => i.type === "consumable"
      && i.system.type.value === "scroll" && i.name.includes("Misty Step"));
    return choices.length === 0 && !!scroll && scroll.system.rarity === "uncommon";`,
  );
});

test("Empower at the Meditation Chamber: the next event is rolled twice and the player picks", async () => {
  // Arrange: the player issues Empower; the GM's client records it
  await waitFor(
    player.page,
    `const room = game.actors.get(arg.heroId).items.get(arg.chamberId);
    const order = room.system.activities.find((a) => a.type === "order" && a.order === "empower");
    return !!(await order?.use({ costs: { days: 7, gold: 0 } }, { configure: false }, {}));`,
  );
  await waitFor(
    gm.page,
    `${STATE} return bastion.getFlag("${M}", "innerPeace") === true;`,
  );

  // Act: a 1 (all is well) and a 100 (treasure); the player takes treasure
  await rollEvent([ONES, HIGHEST]);
  await waitFor(player.page, `${STATE} return choices.length === 1;`);
  await pressOnCard(player.page, `[data-ib-choice="take1"]`);

  // Assert: the treasure's card, the charge used
  await waitFor(
    gm.page,
    `${STATE}
    return choices.length === 0 && last?.getFlag("${M}", "event") === "treasure"
      && bastion.getFlag("${M}", "innerPeace") === undefined;`,
  );
});

test("an unpaid bribe arrests the hireling and shuts the room at the next turn's end", async () => {
  // Arrange
  await rollEvent([CRIMINAL]);
  await waitFor(gm.page, `${STATE} return choices.length === 1;`);
  const roomId = await evaluate<string>(
    gm.page,
    `${STATE} return choices[0].facilityId;`,
    ctx,
  );

  // Act
  await endTurn();
  await endTurn();

  // Assert
  await waitFor(
    gm.page,
    `${STATE}
    return choices.length === 0 && hero.items.get(arg.roomId)?.system.disabled === true
      && ledger.some((e) => e.source === "bribe" && e.status === "declined");`,
    { ...ctx, roomId },
  );
});

test("an owner away and out of touch can't answer; the GM answers for them", async () => {
  // Arrange
  await evaluate(
    gm.page,
    `await game.modules.get("${M}").api.bastion.setPresence(arg.heroUuid,
      { away: true, canCommunicate: false, outOfCommission: false });`,
    ctx,
  );
  await rollEvent([AID]);
  await waitFor(player.page, `${STATE} return choices.length === 1;`);

  // Act: the player's decline is refused; the GM's goes through
  await pressOnCard(player.page, `[data-ib-choice="decline"]`);
  await waitFor(
    player.page,
    `return document.querySelector("#notifications")?.textContent
      .includes("a GM can answer for them") ?? false;`,
  );
  await pressOnCard(gm.page, `[data-ib-choice="decline"]`);

  // Assert
  await waitFor(gm.page, `${STATE} return choices.length === 0;`);
  await evaluate(
    gm.page,
    `await game.modules.get("${M}").api.bastion.setPresence(arg.heroUuid,
      { away: false, canCommunicate: false, outOfCommission: false });`,
    ctx,
  );
});

test("a run stops for a choice its week leaves, and the GM answers it", async () => {
  // Arrange: the week's Maintain rolls an opportunity
  await fixDice([OPPORTUNITY]);

  // Act: one week from the Turn Console
  await evaluate(gm.page, `game.modules.get("${M}").api.bastion.console();`);
  await gm.page.locator(`[data-ib-console='run']`).click();
  const run = gm.page.locator(`#${M}-run`);
  const weeks = run.locator("[name='weeks']");
  await expect(weeks).toBeVisible({ timeout: 15_000 });
  await weeks.fill("1");
  await weeks.dispatchEvent("change");
  await run
    .locator("[data-ib-run='play']")
    .filter({ hasText: "Play 1 week" })
    .click();
  const stop = dialogNamed(gm.page, "The run stopped for an event");
  await expect(stop).toContainText("E2E Events Hero", { timeout: 30_000 });
  await stop.locator("button[data-action='decline']").click();

  // Assert
  await expect(run).toContainText("Done: 1 week(s) played", {
    timeout: 30_000,
  });
  await waitFor(
    gm.page,
    `${STATE}
    return choices.length === 0
      && ledger.filter((e) => e.source === "event" && e.status === "declined").length === 3;`,
  );
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});
