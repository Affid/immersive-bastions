// The Bastion window's History tab, end to end with a GM and a player in
// two browsers, without the DMG module's table (the module's own d100),
// "Confirm event effects" off except where a held event is wanted: a
// turn's row for the player and the GM, the undo note only for the GM; an
// undone turn's row gone and back when played again; a Maintain turn's
// event, the Overview's line and its History button, the keyboard; a held
// Attack unnamed for the player until a GM dismisses it. Everything is
// named "E2E History" and deleted afterwards; the settings are put back.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
/** A d100 draw u gives ceil((1 - u) * 100): 10 is All is well, 53 an Attack. */
const ALL_IS_WELL = 0.9;
const ATTACK = 0.475;
/** Every die past the list rolls a 1. */
const ONES = 0.999;
/** Past the module's window for a repeated advance. */
const REPEAT_WAIT_MS = 2_100;

interface Ctx {
  heroId: string;
  heroUuid: string;
  table: unknown;
  confirm: unknown;
  orders: unknown;
  /** dnd5e's bastion setting as it was, put back afterwards. */
  bastions: unknown;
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

const RESTORE_DICE = `if (globalThis.__e2eUniform) CONFIG.Dice.randomUniform = globalThis.__e2eUniform;`;

const CLEAN = `
  ${RESTORE_DICE}
  for (const a of [...foundry.applications.instances.values()])
    if (a.id?.startsWith("${M}-")) await a.close();
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E History")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E History") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E History"))) await i.delete();
`;

/** The hero, its bastion and its turn log's entries. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const log = Object.values(bastion?.getFlag("${M}", "turnLog") ?? {});
  const entry = (turn) => log.find((e) => e.turn === turn);
`;

async function waitFor(page: Page, script: string, arg: unknown = ctx) {
  try {
    await expect
      .poll(() => evaluate<boolean>(page, script, arg), { timeout: 40_000 })
      .toBe(true);
  } catch (error: unknown) {
    const log = await evaluate(
      gm.page,
      `${STATE} return { log: log.map((e) => ({ turn: e.turn, mode: e.mode, event: e.event, held: e.held })),
        gm: game.settings.get("${M}", "bastionState")?.[bastion?.id],
        cards: game.messages.contents.slice(-6).map((m) => m.flags["${M}"] ?? null) };`,
      ctx,
    ).catch(() => "unread");
    throw new Error(`${String(error)}\nLog: ${JSON.stringify(log)}`, {
      cause: error,
    });
  }
}

/** Fixes every die on the GM's page; past the list, every die rolls a 1. */
const fixDice = (values: readonly number[]): Promise<void> =>
  evaluate(
    gm.page,
    `globalThis.__e2eUniform ??= CONFIG.Dice.randomUniform;
    const queue = [...arg];
    CONFIG.Dice.randomUniform = () => queue.shift() ?? ${ONES};`,
    values,
  );

/** A bastion turn for the hero, as dnd5e's button does it, once logged. */
async function playTurn(turn: number): Promise<void> {
  // Two advances at one world time within 2 seconds count as one turn
  // (REPEAT_WINDOW_MS); the clock doesn't move between these turns.
  await gm.page.waitForTimeout(REPEAT_WAIT_MS);
  await evaluate(
    gm.page,
    `await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg));`,
    ctx.heroId,
  );
  await waitFor(gm.page, `${STATE} return !!entry(arg.turn)?.undo;`, {
    ...ctx,
    turn,
  });
}

/** Opens the hero's Bastion window on a tab, through the api. */
async function open(v: Visitor, tab: string): Promise<Locator> {
  const opened = await evaluate<boolean>(
    v.page,
    `return game.modules.get("${M}").api.bastion.open(arg.uuid, arg.tab);`,
    { uuid: ctx.heroUuid, tab },
  );
  expect(opened).toBe(true);
  const win = v.page.locator(`#${M}-bastion-${ctx.heroId}`);
  await expect(win.locator(`[data-ib-panel="${tab}"]`)).toBeVisible();
  return win;
}

const card = (win: Locator, turn: number): Locator =>
  win
    .locator(`[data-ib-panel="history"] li.ib-card`)
    .filter({ hasText: `Bastion turn ${String(turn)}` });

/**
 * The player chooses Maintain on the Overview; with "Players can change
 * orders" off it asks first, and its event is rolled at once.
 */
async function maintain(): Promise<void> {
  const win = await open(player, "overview");
  await win.locator(`[data-ib-turn="maintain"]`).click();
  await player.page
    .locator("dialog.application")
    .filter({ hasText: "Maintain this bastion turn?" })
    .locator("button[data-action='yes']")
    .click();
  await waitFor(
    gm.page,
    `${STATE} return bastion.getFlag("${M}", "turnRecord")?.mode === "maintain";`,
  );
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const table = game.settings.get("${M}", "eventTable");
    const confirm = game.settings.get("${M}", "confirmEvents");
    const orders = game.settings.get("${M}", "changeOrders");
    await game.settings.set("${M}", "eventTable", "");
    await game.settings.set("${M}", "confirmEvents", false);
    await game.settings.set("${M}", "changeOrders", false);
    const config = game.settings.get("dnd5e", "bastionConfiguration");
    const bastions = foundry.utils.deepClone(config.toObject?.() ?? config);
    if (!bastions.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...bastions, enabled: true });
    const playerId = game.users.getName("Player1").id;
    const sword = await Item.create({ name: "E2E History Sword", type: "weapon" });
    const hero = await Actor.create({ name: "E2E History Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E History Fighter", type: "class", system: { levels: 9 } }]);
    await hero.createEmbeddedDocuments("Item", [
      { name: "E2E History Smithy", type: "facility", system: {
        type: { value: "special", subtype: "smithy" }, building: { built: true }, size: "roomy",
        progress: { value: 6, max: 7, order: "craft", paid: true }, craft: { item: sword.uuid, quantity: 2 } } },
    ]);
    return { heroId: hero.id, heroUuid: hero.uuid, table, confirm, orders, bastions };`,
  );
  // The bastion exists and the Smithy is staffed before any turn, so no
  // hiring lands inside a turn's record.
  await waitFor(
    gm.page,
    `${STATE} const smithy = hero.items.find((i) => i.type === "facility");
    return !!bastion && smithy.system.hirelings.value.length
      >= Math.min(smithy.system.hirelings.max ?? 0, 1);`,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `${CLEAN}
    await game.settings.set("${M}", "eventTable", arg.table);
    await game.settings.set("${M}", "confirmEvents", arg.confirm);
    await game.settings.set("${M}", "changeOrders", arg.orders ?? true);
    await game.settings.set("dnd5e", "bastionConfiguration", arg.bastions);`,
    ctx,
  );
  // Unset when the setup failed before the player joined.
  await (player as Visitor | undefined)?.close();
  await gm.close();
});

test("a turn's row shows the player what it did, and the GM that it can be undone", async () => {
  // Arrange: the check before the advance records the Smithy's craft,
  // which makes it an Orders turn
  const empty = await open(player, "history");
  await expect(empty).toContainText("No bastion turns recorded yet");

  // Act
  await playTurn(1);

  // Assert: the player's open window redrew with the row
  const mine = card(empty, 1);
  await expect(mine).toContainText("Orders given");
  await expect(mine).not.toContainText("Bastion Event");
  await expect(mine).toContainText("E2E History Smithy: Craft");
  await expect(mine).toContainText("2 × E2E History Sword");
  await expect(mine).not.toContainText("Turn Console");
  const theirs = card(await open(gm, "history"), 1);
  await expect(theirs).toContainText(
    "This bastion turn can be undone from the Turn Console.",
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("an undone turn's row goes, and comes back when the turn is played again", async () => {
  // Act
  const answer = await evaluate<string>(
    gm.page,
    `return game.modules.get("${M}").api.bastion.revert(arg);`,
    ctx.heroUuid,
  );

  // Assert
  expect(answer).toBe("reverted");
  const win = await open(player, "history");
  await expect(win).toContainText("No bastion turns recorded yet");
  await playTurn(1);
  await expect(card(win, 1)).toContainText("2 × E2E History Sword");
  expect(player.errors).toEqual([]);
});

test("a Maintain turn's event is in its row; the Overview's line opens History", async () => {
  // Arrange: Maintain rolls All is well at once, days before the turn ends
  await fixDice([ALL_IS_WELL]);
  await maintain();
  await waitFor(
    gm.page,
    `${STATE} return game.settings.get("${M}", "bastionState")?.[bastion.id]?.rolledFor === 1;`,
  );

  // Act
  await playTurn(2);

  // Assert
  const win = await open(player, "overview");
  await expect(win.locator(`[data-ib-panel="overview"]`)).toContainText(
    "Last bastion turn (2): Maintain, All is well.",
  );
  await win.locator(`[data-ib-show-tab="history"]`).click();
  const tab = win.locator(`[data-ib-tab="history"]`);
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(tab).toBeFocused();
  await expect(card(win, 2)).toContainText("Bastion Event: All is well");
  await expect(card(win, 2)).toContainText("Maintain");
  // The keyboard: Guide at the end, History just before it
  await tab.press("End");
  await win.locator(`[data-ib-tab="guide"]`).press("ArrowLeft");
  await expect(tab).toBeFocused();
  await expect(win.locator(`[data-ib-panel="history"]`)).toBeVisible();
  expect(player.errors).toEqual([]);
});

test("a held Attack is unnamed for the player until a GM dismisses it", async () => {
  // Arrange: Maintain with "Confirm event effects" on: the Attack waits
  await evaluate(
    gm.page,
    `await game.settings.set("${M}", "confirmEvents", true);`,
  );
  await fixDice([ATTACK]);
  await maintain();
  await playTurn(3);
  await waitFor(gm.page, `${STATE} return entry(3)?.held === true;`);

  // Act / Assert: waiting
  const mine = card(await open(player, "history"), 3);
  await expect(mine).toContainText("Bastion Event: waits for a GM");
  await expect(mine).not.toContainText("Attack");
  const theirs = card(await open(gm, "history"), 3);
  await expect(theirs).toContainText("Bastion Event: Attack");
  await expect(theirs).toContainText("Waits for a GM");

  // Act / Assert: dismissed from the GM's Overview
  const overview = await open(gm, "overview");
  await overview.locator(`[data-ib-choice="decline"]`).click();
  await expect(card(await open(player, "history"), 3)).toContainText(
    "Bastion Event: decided by a GM",
  );
  await expect(card(await open(gm, "history"), 3)).not.toContainText(
    "Waits for a GM",
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});
