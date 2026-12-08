// Undoing the last bastion turn, end to end with a GM and a player in two
// browsers, without the DMG module's table (the module's own d100), with
// "Confirm event effects" off while it runs: a turn whose craft is
// delivered and whose sale pays the purse, undone from the Turn Console's
// preview; an undo blocked once the player takes the delivered item; an
// Attack and its losses undone through the api; the turn's end alone undone
// (dnd5e's calendar call), the clock unmoved; a player refused. Everything
// is named "E2E Revert" and deleted afterwards; the settings are put back.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const WINDOW = `#${M}-console`;
/** A d100 draw u gives ceil((1 - u) * 100): 53 is an Attack. */
const ATTACK = 0.475;
/** Every die past the list rolls a 1. */
const ONES = 0.999;

interface Ctx {
  heroId: string;
  heroUuid: string;
  keepId: string;
  keepUuid: string;
  smithyId: string;
  storeId: string;
  barrackId: string;
  swordUuid: string;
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

/** What the bastions hold, read when a wait fails, to say why. */
const DUMP = `
  const hero = game.actors.get(arg.heroId);
  const keep = game.actors.get(arg.keepId);
  const bastionOf = (c) => game.actors.get(c?.getFlag("${M}", "bastionActor") ?? "");
  const read = (c) => {
    const b = bastionOf(c);
    const log = Object.values(b?.getFlag("${M}", "turnLog") ?? {});
    return { facilities: c?.items.filter((i) => i.type === "facility").map((f) =>
        ({ name: f.name, progress: f.system.progress, disabled: f.system.disabled, defenders: f.system.defenders?.value?.length })),
      purse: b?.system.currency, items: b?.items.map((i) => i.name), holds: b?.getFlag("${M}", "orderHolds"),
      record: b?.getFlag("${M}", "turnRecord"), log: log.map((e) => ({ turn: e.turn, undo: !!e.undo, noUndo: e.noUndo })) };
  };
  const notices = [...document.querySelectorAll("#notifications li, #notifications .notification")]
    .map((n) => n.textContent.trim());
  return { hero: read(hero), keep: read(keep), notices };`;

async function waitFor(
  page: Page,
  script: string,
  arg: unknown = ctx,
): Promise<void> {
  try {
    await expect
      .poll(() => evaluate<boolean>(page, script, arg), { timeout: 40_000 })
      .toBe(true);
  } catch (error: unknown) {
    const state = await evaluate(gm.page, DUMP, ctx).catch(() => "unread");
    throw new Error(`${String(error)}\nState: ${JSON.stringify(state)}`, {
      cause: error,
    });
  }
}

const RESTORE_DICE = `if (globalThis.__e2eUniform) CONFIG.Dice.randomUniform = globalThis.__e2eUniform;`;

const CLEAN = `
  ${RESTORE_DICE}
  for (const a of [...foundry.applications.instances.values()])
    if (a.id?.startsWith("${M}-")) await a.close();
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E Revert")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.includes("E2E Revert") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Revert"))) await i.delete();
`;

/** The characters, their facilities, bastions and newest turn log entries. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const keep = game.actors.get(arg.keepId);
  const smithy = hero.items.get(arg.smithyId);
  const store = hero.items.get(arg.storeId);
  const barrack = keep.items.get(arg.barrackId);
  const bastionOf = (c) => game.actors.get(c.getFlag("${M}", "bastionActor") ?? "");
  const storage = bastionOf(hero);
  const keepBastion = bastionOf(keep);
  const newest = (b) => Object.values(b?.getFlag("${M}", "turnLog") ?? {}).sort((x, y) => y.turn - x.turn)[0];
  const swords = storage?.items.filter((i) => i.name === "E2E Revert Sword") ?? [];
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

/** A bastion turn for one character, as dnd5e's button does it. */
async function advance(id: string, duration?: number): Promise<void> {
  await evaluate(
    gm.page,
    `await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.id),
      arg.duration === null ? undefined : { duration: arg.duration });`,
    { id, duration: duration ?? null },
  );
}

/** Waits for a character's newest turn log entry with an undo record. */
const logged = (who: "hero" | "keep", turn: number): Promise<void> =>
  waitFor(
    gm.page,
    `${STATE}
    const entry = newest(${who === "hero" ? "storage" : "keepBastion"});
    return entry?.turn === arg.turn && !!entry.undo;`,
    { ...ctx, turn },
  );

const revert = (page: Page, uuid: string): Promise<string> =>
  evaluate<string>(
    page,
    `return game.modules.get("${M}").api.bastion.revert(arg);`,
    uuid,
  );

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const table = game.settings.get("${M}", "eventTable");
    const confirm = game.settings.get("${M}", "confirmEvents");
    await game.settings.set("${M}", "eventTable", "");
    await game.settings.set("${M}", "confirmEvents", false);
    const config = game.settings.get("dnd5e", "bastionConfiguration");
    const plain = config.toObject?.() ?? config;
    if (!plain.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...plain, enabled: true });
    const playerId = game.users.getName("Player1").id;
    const sword = await Item.create({ name: "E2E Revert Sword", type: "weapon" });
    const guard = await Actor.create({ name: "E2E Revert Guard", type: "npc" });
    const hero = await Actor.create({ name: "E2E Revert Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 100 } } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Revert Fighter", type: "class", system: { levels: 9 } }]);
    // Foundry may return created items in any order: found by name below.
    // The Storehouse holds level 9's limits, so the GM's client raises nothing.
    await hero.createEmbeddedDocuments("Item", [
      { name: "E2E Revert Smithy", type: "facility", system: {
        type: { value: "special", subtype: "smithy" }, building: { built: true }, size: "roomy",
        progress: { value: 6, max: 7, order: "craft", paid: true }, craft: { item: sword.uuid, quantity: 2 } } },
      { name: "E2E Revert Storehouse", type: "facility", system: {
        type: { value: "special", subtype: "storehouse" }, building: { built: true }, size: "roomy",
        progress: { value: 6, max: 7, order: "trade", paid: true },
        trade: { profit: 20, stock: { value: 100, max: 2000 }, pending: { operation: "sell", value: 50 } } } },
    ]);
    const smithy = hero.items.getName("E2E Revert Smithy");
    const store = hero.items.getName("E2E Revert Storehouse");
    const keep = await Actor.create({ name: "E2E Revert Keep", type: "character",
      ownership: { default: 0, [playerId]: 3 } });
    await keep.createEmbeddedDocuments("Item", [{ name: "E2E Revert Paladin", type: "class", system: { levels: 9 } }]);
    const [barrack] = await keep.createEmbeddedDocuments("Item", [
      { name: "E2E Revert Barrack", type: "facility", system: {
        type: { value: "special", subtype: "barrack" }, building: { built: true }, size: "roomy",
        defenders: { value: [guard.uuid, guard.uuid, guard.uuid], max: 12 }, hirelings: { value: [], max: 1 } } },
    ]);
    return { heroId: hero.id, heroUuid: hero.uuid, keepId: keep.id, keepUuid: keep.uuid,
      smithyId: smithy.id, storeId: store.id, barrackId: barrack.id, swordUuid: sword.uuid, table, confirm };`,
  );
  // Both bastions exist and every facility is staffed before any turn,
  // so no hiring lands inside a turn's record.
  await waitFor(
    gm.page,
    `${STATE} return !!storage && !!keepBastion && [smithy, store, barrack].every((f) =>
      f.system.hirelings.value.length >= Math.min(f.system.hirelings.max ?? 0, 1));`,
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

test("the GM undoes a turn from the Turn Console: progress, storage and purse back", async () => {
  // Arrange: the craft and the sale finish, the sword and 60 gp arrive
  await fixDice([]);
  await advance(ctx.heroId);
  await logged("hero", 1);
  await waitFor(
    gm.page,
    `${STATE} return swords.length === 1 && storage.system.currency.gp === 60
      && smithy.system.progress.order === "" && store.system.trade.stock.value === 50;`,
  );

  // Act: the preview, then Undo, inside the window
  await evaluate(gm.page, `game.modules.get("${M}").api.bastion.console();`);
  const win = gm.page.locator(WINDOW);
  await win.locator("[data-ib-console='undo']").click();
  const box = win.locator(`[data-ib-undo-tick="${ctx.heroUuid}"]`);
  await expect(box).toBeChecked();
  await expect(win.locator("[data-ib-undo-card]")).toContainText(
    "E2E Revert Smithy",
  );
  for (const other of await win
    .locator(
      `[data-ib-undo-tick]:not([data-ib-undo-tick="${ctx.heroUuid}"]):checked`,
    )
    .all())
    await other.uncheck();
  await win.locator("[data-ib-undo='go']").click();

  // Assert: everything back, the log's entry gone, the player told
  await waitFor(
    gm.page,
    `${STATE} const p = smithy.system.progress;
    return p.value === 6 && p.max === 7 && p.order === "craft" && swords.length === 0
      && storage.system.currency.gp === 0 && store.system.trade.stock.value === 100
      && store.system.trade.pending.value === 50 && newest(storage) === undefined;`,
  );
  await waitFor(
    player.page,
    `return game.messages.contents.some((m) => m.getFlag("${M}", "card") === "revert"
      && m.getFlag("${M}", "actorUuid") === arg.heroUuid);`,
  );
  await expect(win.locator("[data-ib-undo-card]")).toHaveCount(0);
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});

test("an undo is blocked once the player takes the delivered sword", async () => {
  // Arrange: the turn again; the player drops the sword on their sheet
  await advance(ctx.heroId);
  await logged("hero", 1);
  const swordUuid = await evaluate<string>(
    gm.page,
    `${STATE} return swords[0]?.uuid ?? "";`,
    ctx,
  );
  await evaluate(
    player.page,
    `const hero = game.actors.get(arg.heroId);
     Hooks.call("dropActorSheetData", hero, hero.sheet, { type: "Item", uuid: arg.swordUuid });`,
    { ...ctx, swordUuid },
  );
  await waitFor(
    gm.page,
    `${STATE} return swords.length === 0 && hero.items.some((i) => i.name === "E2E Revert Sword");`,
  );

  // Act
  const answer = await revert(gm.page, ctx.heroUuid);

  // Assert: nothing changed, and the preview says why
  expect(answer).toBe("changed");
  await waitFor(
    gm.page,
    `${STATE} return smithy.system.progress.order === "" && !!newest(storage)?.undo;`,
  );
  const win = gm.page.locator(WINDOW);
  await win.locator("[data-ib-console='undo']").click();
  await expect(
    win.locator(`[data-ib-undo-tick="${ctx.heroUuid}"]`),
  ).toBeDisabled();
  await expect(win.locator("[data-ib-undo-card]")).toContainText(
    "E2E Revert Sword is no longer where the bastion turn put it",
  );
  await win.locator("[data-ib-undo='cancel']").click();
  expect(gm.errors).toEqual([]);
});

test("an Attack and its losses are undone through the api; a player is refused", async () => {
  // Arrange: no orders, so the turn's end rolls an Attack; every die a 1
  await fixDice([ATTACK]);
  await advance(ctx.keepId);
  await logged("keep", 1);
  await waitFor(
    gm.page,
    `${STATE} return barrack.system.defenders.value.length < 3;`,
  );

  // Act
  const refused = await revert(player.page, ctx.keepUuid);
  const answer = await revert(gm.page, ctx.keepUuid);
  const again = await revert(gm.page, ctx.keepUuid);

  // Assert
  expect(refused).toBe("forbidden");
  expect(answer).toBe("reverted");
  expect(again).toBe("missing");
  await waitFor(
    gm.page,
    `${STATE} return barrack.system.defenders.value.length === 3
      && barrack.system.disabled === false && newest(keepBastion) === undefined;`,
  );
  expect(gm.errors).toEqual([]);
});

test("the turn's end alone is undone in calendar mode, and the clock stays", async () => {
  // Arrange: a shut Barrack, repaired by dnd5e's turn button with no days
  await fixDice([]);
  await evaluate(
    gm.page,
    `${STATE} await barrack.update({ "system.disabled": true });`,
    ctx,
  );
  await advance(ctx.keepId, 0);
  await logged("keep", 1);
  await waitFor(
    gm.page,
    `${STATE} return barrack.system.disabled === false && newest(keepBastion).days === 0;`,
  );
  const clock = await evaluate<number>(gm.page, `return game.time.worldTime;`);

  // Act
  const answer = await revert(gm.page, ctx.keepUuid);

  // Assert
  expect(answer).toBe("reverted");
  await waitFor(
    gm.page,
    `${STATE} return barrack.system.disabled === true && game.time.worldTime === arg.clock;`,
    { ...ctx, clock },
  );
  expect(gm.errors).toEqual([]);
});
