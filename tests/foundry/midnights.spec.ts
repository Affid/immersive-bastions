// Calendar mode's days in the History tab (docs/PLAN.md 13), end to end
// with a GM and a player in two browsers: dnd5e's calendar on, the clock
// moved 3 days, the Smithy's craft finishing on the second; the player's
// History tab shows it in "This bastion turn so far"; the turn's end puts
// it on its card; the GM's undo of that turn puts it back. "Confirm event
// effects" is off and the event table cleared while it runs, the dice
// fixed for any event; everything is named "E2E Midnights" and deleted
// afterwards; the settings are put back. The clock moves every
// character's facilities those days, as run.spec.ts's calendar run does;
// the module writes a day's record only where an order is under way.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const DAY = 86_400;
/** A d100 draw u gives ceil((1 - u) * 100): 10 is All is well. */
const ALL_IS_WELL = 0.9;
/** Every die past the list rolls a 1. */
const ONES = 0.999;
const SO_FAR = "This bastion turn so far";
const OLD_NOTE = "this lists what the bastion turn's end did";

interface Ctx {
  heroId: string;
  heroUuid: string;
  table: unknown;
  confirm: unknown;
  /** dnd5e's bastion and calendar settings as they were, put back after. */
  bastions: unknown;
  calendar: unknown;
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

/** Only the spec's own: its hero, the hero's actors and folder, its sword. */
const CLEAN = `
  ${RESTORE_DICE}
  for (const a of [...foundry.applications.instances.values()])
    if (a.id?.startsWith("${M}-")) await a.close();
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E Midnights")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Midnights") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
  for (const f of game.folders.filter((f) => heroes.has(f.getFlag("${M}", "folderOf")))) await f.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Midnights"))) await i.delete();
`;

/** The hero, its bastion, the days' record and the turn log's entries. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const days = bastion?.getFlag("${M}", "turnDays");
  const log = Object.values(bastion?.getFlag("${M}", "turnLog") ?? {});
  const entry = (turn) => log.find((e) => e.turn === turn);
`;

async function waitFor(page: Page, script: string, arg: unknown = ctx) {
  try {
    await expect
      .poll(() => evaluate<boolean>(page, script, arg), { timeout: 40_000 })
      .toBe(true);
  } catch (error: unknown) {
    const state = await evaluate(
      gm.page,
      `${STATE} return { days, log: log.map((e) => ({ turn: e.turn, completed: e.completed, noUndo: e.noUndo })),
        smithy: hero.items.find((i) => i.type === "facility")?.system.progress };`,
      ctx,
    ).catch(() => "unread");
    throw new Error(`${String(error)}\nState: ${JSON.stringify(state)}`, {
      cause: error,
    });
  }
}

/** Opens the hero's Bastion window on its History tab, through the api. */
async function history(v: Visitor): Promise<Locator> {
  const opened = await evaluate<boolean>(
    v.page,
    `return game.modules.get("${M}").api.bastion.open(arg, "history");`,
    ctx.heroUuid,
  );
  expect(opened).toBe(true);
  const panel = v.page
    .locator(`#${M}-bastion-${ctx.heroId}`)
    .locator(`[data-ib-panel="history"]`);
  await expect(panel).toBeVisible();
  return panel;
}

const card = (panel: Locator, title: string): Locator =>
  panel.locator("li.ib-card").filter({ hasText: title });

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const plain = (s) => foundry.utils.deepClone(s.toObject?.() ?? s);
    const table = game.settings.get("${M}", "eventTable");
    const confirm = game.settings.get("${M}", "confirmEvents");
    const bastions = plain(game.settings.get("dnd5e", "bastionConfiguration"));
    const calendar = plain(game.settings.get("dnd5e", "calendarConfig"));
    await game.settings.set("${M}", "eventTable", "");
    await game.settings.set("${M}", "confirmEvents", false);
    if (!bastions.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...bastions, enabled: true });
    const playerId = game.users.getName("Player1").id;
    const sword = await Item.create({ name: "E2E Midnights Sword", type: "weapon" });
    const hero = await Actor.create({ name: "E2E Midnights Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Midnights Fighter", type: "class", system: { levels: 9 } }]);
    await hero.createEmbeddedDocuments("Item", [
      { name: "E2E Midnights Smithy", type: "facility", system: {
        type: { value: "special", subtype: "smithy" }, building: { built: true }, size: "roomy",
        progress: { value: 5, max: 7, order: "craft", paid: true }, craft: { item: sword.uuid, quantity: 1 } } },
    ]);
    return { heroId: hero.id, heroUuid: hero.uuid, table, confirm, bastions, calendar };`,
  );
  // The bastion exists and the Smithy is staffed before the days pass.
  await waitFor(
    gm.page,
    `${STATE} const smithy = hero.items.find((i) => i.type === "facility");
    return !!bastion && smithy.system.hirelings.value.length
      >= Math.min(smithy.system.hirelings.max ?? 0, 1);`,
  );
  await evaluate(
    gm.page,
    `await game.settings.set("dnd5e", "calendarConfig", { ...arg, enabled: true });`,
    ctx.calendar,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `${CLEAN}
    await game.settings.set("dnd5e", "calendarConfig", arg.calendar);
    await game.settings.set("${M}", "eventTable", arg.table);
    await game.settings.set("${M}", "confirmEvents", arg.confirm);
    await game.settings.set("dnd5e", "bastionConfiguration", arg.bastions);`,
    ctx,
  );
  // Unset when the setup failed before the player joined.
  await (player as Visitor | undefined)?.close();
  await gm.close();
});

test("the days finish the Smithy's craft, shown in this bastion turn so far", async () => {
  // Arrange
  const panel = await history(player);
  await expect(panel).toContainText("No bastion turns recorded yet");

  // Act: three midnights; the craft is done on the second
  await evaluate(gm.page, `await game.time.advance(3 * ${String(DAY)});`);

  // Assert: the record, the sword in storage, and the player's open tab
  await waitFor(
    gm.page,
    `${STATE} return days?.completed?.[0]?.order === "craft"
      && bastion.items.some((i) => i.name === "E2E Midnights Sword");`,
  );
  const soFar = card(panel, SO_FAR);
  await expect(soFar).toContainText("Days passing");
  await expect(soFar).toContainText("E2E Midnights Smithy: Craft");
  await expect(soFar).toContainText("1 × E2E Midnights Sword");
  await expect(panel).not.toContainText("Bastion turn 1");
  expect(
    await evaluate<number>(gm.page, `${STATE} return log.length;`, ctx),
  ).toBe(0);
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("the turn's end puts the days' lines on its card", async () => {
  // Arrange: any Bastion Event rolled is All is well
  await evaluate(
    gm.page,
    `globalThis.__e2eUniform ??= CONFIG.Dice.randomUniform;
    const queue = [${String(ALL_IS_WELL)}];
    CONFIG.Dice.randomUniform = () => queue.shift() ?? ${String(ONES)};`,
  );

  // Act: dnd5e's turn in calendar mode, a duration of 0, for the hero
  await evaluate(
    gm.page,
    `await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg));`,
    ctx.heroId,
  );

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return !!entry(1)?.undo && days === undefined;`,
  );
  const panel = await history(player);
  const turn = card(panel, "Bastion turn 1");
  await expect(turn).toContainText("Calendar");
  await expect(turn).toContainText("E2E Midnights Smithy: Craft");
  await expect(turn).toContainText("1 × E2E Midnights Sword");
  await expect(turn).not.toContainText(OLD_NOTE);
  await expect(card(panel, SO_FAR)).toHaveCount(0);
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("undoing the turn's end puts its days' lines back in so far", async () => {
  // Act
  const answer = await evaluate<string>(
    gm.page,
    `return game.modules.get("${M}").api.bastion.revert(arg);`,
    ctx.heroUuid,
  );

  // Assert
  expect(answer).toBe("reverted");
  await waitFor(
    gm.page,
    `${STATE} return log.length === 0 && days?.completed?.[0]?.order === "craft";`,
  );
  const panel = await history(player);
  await expect(card(panel, SO_FAR)).toContainText(
    "E2E Midnights Smithy: Craft",
  );
  await expect(panel).not.toContainText("Bastion turn 1");
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});
