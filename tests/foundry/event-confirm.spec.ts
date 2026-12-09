// The GM confirms Bastion Events ("Confirm event effects", on), end to end
// with a GM and a player in two browsers, without the DMG module's table
// (the module's own d100): a player's Maintain rolls an Attack that waits
// for the GM, unseen by the player until the GM applies it from its card;
// Treasure dismissed from the Overview changes nothing; a held event left
// past the next turn's end applies; a player's own Apply is refused; Apply
// all in the Turn Console applies every held event; a run asks about a
// held event in its dialog alone and the GM applies it there, or stops,
// leaving it on the GMs' card; with the setting off an event applies at
// once. Everything is named "E2E Confirm" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
/** A d100 draw u gives ceil((1 - u) * 100). */
const ATTACK = 0.465; // 54
const VISITORS = 0.325; // 68
const LOST = 0.215; // 79
const TREASURE = 0.001; // 100
const ONES = 0.999;

interface Ctx {
  heroId: string;
  heroUuid: string;
  barrackId: string;
  table: unknown;
  confirm: unknown;
  orders: unknown;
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
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E Confirm")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.includes("E2E Confirm") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
`;

/** The hero, its Barrack, its bastion actor, open choices and cards. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const barrack = hero.items.get(arg.barrackId);
  const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const choices = Object.values(bastion?.getFlag("${M}", "eventChoices") ?? {});
  const held = choices.filter((c) => c.kind === "held");
  const purse = bastion?.system.currency.gp ?? 0;
  const cards = game.messages.contents.filter((m) => m.getFlag("${M}", "actorUuid") === hero.uuid);
  const last = cards.at(-1);
  const art = bastion?.items.filter((i) => i.type === "loot" && i.system.price?.value === 25).length ?? 0;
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

/** Reads a number from the GM's page. */
const read = (script: string): Promise<number> =>
  evaluate<number>(gm.page, `${STATE} ${script}`, ctx);

/** A bastion turn ends for the hero; its own event, if any, is calm. */
const endTurn = async (): Promise<void> => {
  await fixDice([]);
  await evaluate(
    gm.page,
    `await game.time.advance(7 * 86400);
    await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId));`,
    ctx,
  );
};

const setConfirm = (on: boolean): Promise<void> =>
  evaluate(
    gm.page,
    `await game.settings.set("${M}", "confirmEvents", arg);`,
    on,
  );

const bastionWindow = (page: Page) =>
  page.locator(`#${M}-bastion-${ctx.heroId}`);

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
    await game.settings.set("${M}", "confirmEvents", true);
    // Maintain rolls its event at once (order-changes.spec.ts tests it open).
    await game.settings.set("${M}", "changeOrders", false);
    const config = game.settings.get("dnd5e", "bastionConfiguration");
    const plain = config.toObject?.() ?? config;
    if (!plain.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...plain, enabled: true });
    const playerId = game.users.getName("Player1").id;
    const guard = await Actor.create({ name: "E2E Confirm Guard", type: "npc" });
    const hero = await Actor.create({ name: "E2E Confirm Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Confirm Fighter", type: "class", system: { levels: 9 } }]);
    const [barrack] = await hero.createEmbeddedDocuments("Item", [
      { name: "E2E Confirm Barrack", type: "facility", system: {
        type: { value: "special", subtype: "barrack" }, building: { built: true }, size: "roomy",
        defenders: { value: [guard.uuid, guard.uuid, guard.uuid], max: 12 }, hirelings: { value: [], max: 1 } } },
    ]);
    return { heroId: hero.id, heroUuid: hero.uuid, barrackId: barrack.id, table, confirm, orders };`,
  );
  // Auto-staffing hires for the Barrack.
  await waitFor(
    gm.page,
    `${STATE} return !!bastion && barrack.system.hirelings.value.length === 1;`,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `${CLEAN}
    await game.settings.set("${M}", "eventTable", arg.table);
    await game.settings.set("${M}", "confirmEvents", arg.confirm);
    await game.settings.set("${M}", "changeOrders", arg.orders ?? true);`,
    ctx,
  );
  await player.close();
  await gm.close();
});

test("a Maintain's Attack waits for the GM, unseen by the player until applied from its card", async () => {
  // Arrange: the player opens the Overview; the GM's dice say Attack
  await evaluate(
    player.page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, "overview");`,
    ctx,
  );
  await expect(bastionWindow(player.page)).toBeVisible({ timeout: 15_000 });
  await fixDice([ATTACK]);

  // Act: the player maintains; the GM's client rolls at once
  const outcome = await evaluate<string>(
    player.page,
    `return game.modules.get("${M}").api.bastion.maintain(arg.heroUuid);`,
    ctx,
  );
  expect(outcome).toBe("maintained");
  await waitFor(gm.page, `${STATE} return held.length === 1;`);

  // Assert: held, nobody dead, the card for the GMs only
  expect(await read(`return barrack.system.defenders.value.length;`)).toBe(3);
  expect(
    await read(
      `return last?.getFlag("${M}", "card") === "held" && last.whisper.length > 0 ? 1 : 0;`,
    ),
  ).toBe(1);
  await waitFor(
    player.page,
    `${STATE}
    // Foundry sends whispers to every client; only recipients see them.
    const heldCard = cards.find((m) => m.getFlag("${M}", "card") === "held");
    return held.length === 1 && heldCard?.visible === false
      && !document.querySelector(\`#chat [data-message-id="\${heldCard.id}"]\`);`,
  );
  await expect(bastionWindow(player.page)).not.toContainText("Attack");

  // Act: the GM applies it from the card; every attack die is a 1
  await waitFor(
    gm.page,
    `${STATE}
    const button = document.querySelector(
      \`#chat [data-message-id="\${last?.id}"] [data-ib-choice="apply"]\`);
    button?.click();
    return !!button;`,
  );

  // Assert: the defenders fall, and the player sees the attack's card
  await waitFor(
    gm.page,
    `${STATE} return held.length === 0 && barrack.system.defenders.value.length === 0;`,
  );
  await waitFor(
    player.page,
    `${STATE} return last?.getFlag("${M}", "event") === "attack" && last.getFlag("${M}", "card") === "event";`,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("Treasure dismissed from the GM's Overview changes nothing", async () => {
  // Arrange
  const before = await read(`return art;`);
  await rollEvent([TREASURE]);
  await waitFor(gm.page, `${STATE} return held.length === 1;`);
  await evaluate(
    gm.page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, "overview");`,
    ctx,
  );
  const overview = bastionWindow(gm.page);
  await expect(overview).toContainText("Treasure", { timeout: 15_000 });

  // Act
  await overview.locator(`[data-ib-choice="decline"]`).click();

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return held.length === 0 && last?.getFlag("${M}", "card") === "dismissed";`,
  );
  expect(await read(`return art;`)).toBe(before);
  expect(gm.errors).toEqual([]);
});

test("a held event left past the next turn's end applies", async () => {
  // Arrange: Friendly Visitors held, their gold a 1 (100 gp)
  await rollEvent([VISITORS]);
  await waitFor(gm.page, `${STATE} return held.length === 1;`);
  const before = await read(`return purse;`);

  // Act: the turn it came in ends, then the next one
  await endTurn();
  const kept = await read(`return held.length;`);
  await endTurn();

  // Assert
  expect(kept).toBe(1);
  await waitFor(
    gm.page,
    `${STATE}
    return held.length === 0 && purse === arg.gold
      && cards.some((m) => m.getFlag("${M}", "card") === "lapse");`,
    { ...ctx, gold: before + 100 },
  );
});

test("a player's own Apply is refused", async () => {
  // Arrange
  await rollEvent([LOST]);
  await waitFor(gm.page, `${STATE} return held.length === 1;`);
  const choiceId = await evaluate<string>(
    gm.page,
    `${STATE} return held[0].id;`,
    ctx,
  );

  // Act: the player asks the GM's client directly
  const answer = await evaluate<{ ok: boolean; code?: string }>(
    player.page,
    `return game.users.activeGM.query("${M}.request", {
      action: "eventAnswer",
      payload: { characterUuid: arg.heroUuid, choiceId: arg.choiceId, answer: { how: "apply" } },
    });`,
    { ...ctx, choiceId },
  );

  // Assert
  expect(answer).toEqual({ ok: false, code: "forbidden" });
  expect(await read(`return held.length;`)).toBe(1);
});

test("Apply all in the Turn Console applies every held event", async () => {
  // Arrange: the lost hirelings still held, and Friendly Visitors
  await rollEvent([VISITORS]);
  await waitFor(gm.page, `${STATE} return held.length === 2;`);
  const before = await read(`return purse;`);
  await evaluate(gm.page, `game.modules.get("${M}").api.bastion.console();`);

  // Act
  await gm.page.locator(`[data-ib-console='apply-all']`).click();

  // Assert: both applied, each with its card, and the gold came
  await waitFor(
    gm.page,
    `${STATE}
    const applied = cards.filter((m) => m.getFlag("${M}", "card") === "event")
      .map((m) => m.getFlag("${M}", "event"));
    return held.length === 0 && purse === arg.gold
      && applied.includes("lost-hirelings") && applied.includes("friendly-visitors");`,
    { ...ctx, gold: before + 100 },
  );
  expect(gm.errors).toEqual([]);
});

/** The hero's cards asking the GMs about a held event. */
const HELD_CARDS = `cards.filter((m) => m.getFlag("${M}", "card") === "held").length`;

/** One week from the Turn Console, and the dialog it stops at for an event. */
async function playOneWeek() {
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
  const stop = gm.page
    .locator("dialog.application")
    .filter({ hasText: "The run stopped for an event" })
    .last();
  await expect(stop).toContainText("Treasure waits for your OK", {
    timeout: 30_000,
  });
  return { run, stop };
}

test("a run asks about a held event in its dialog alone, and the GM applies it", async () => {
  // Arrange: the week's Maintain rolls Treasure; its d100 is a 1 (25 gp art)
  const before = await read(`return art;`);
  const cardsBefore = await read(`return ${HELD_CARDS};`);
  await fixDice([TREASURE]);

  // Act: one week from the Turn Console
  const { run, stop } = await playOneWeek();
  const cardsAsking = await read(`return ${HELD_CARDS};`);
  await stop.locator("button[data-action='apply']").click();

  // Assert: applied, and no card asked the GMs as well
  await expect(run).toContainText("Done: 1 week(s) played", {
    timeout: 30_000,
  });
  await waitFor(
    gm.page,
    `${STATE} return held.length === 0 && art === arg.art;`,
    { ...ctx, art: before + 1 },
  );
  expect(cardsAsking).toBe(cardsBefore);
  expect(await read(`return ${HELD_CARDS};`)).toBe(cardsBefore);
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});

test("a run stopped at a held event leaves it on the GMs' card, which dismisses it", async () => {
  // Arrange: the week rolls Treasure, and the run asks
  const before = await read(`return art;`);
  const cardsBefore = await read(`return ${HELD_CARDS};`);
  await fixDice([TREASURE]);
  const { run, stop } = await playOneWeek();

  // Act: stop the run
  await stop.locator("button[data-action='stop']").click();

  // Assert: still waiting, now on a card for the GMs
  await expect(run).toContainText("Stopped after 1 week(s)", {
    timeout: 30_000,
  });
  await waitFor(
    gm.page,
    `${STATE} return held.length === 1 && ${HELD_CARDS} === arg.cards;`,
    { ...ctx, cards: cardsBefore + 1 },
  );

  // And the card's Dismiss ends it, with nothing found
  await waitFor(
    gm.page,
    `${STATE}
    const card = cards.filter((m) => m.getFlag("${M}", "card") === "held").at(-1);
    const button = document.querySelector(
      \`#chat [data-message-id="\${card?.id}"] [data-ib-choice="decline"]\`);
    button?.click();
    return !!button;`,
  );
  await waitFor(
    gm.page,
    `${STATE} return held.length === 0 && art === arg.art;`,
    { ...ctx, art: before },
  );
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});

test("with the setting off, an event applies as soon as it is rolled", async () => {
  // Arrange
  await setConfirm(false);
  const before = await read(`return purse;`);

  // Act
  await rollEvent([VISITORS]);

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return held.length === 0 && purse === arg.gold && last?.getFlag("${M}", "card") === "event";`,
    { ...ctx, gold: before + 100 },
  );
  await setConfirm(true);
});
