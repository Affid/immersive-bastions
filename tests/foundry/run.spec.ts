// Playing through weeks end to end, as the GM, from the Turn Console: a
// 3-week run in manual mode that delivers a queued craft and rolls the
// Maintain events, an order nobody can pay for that stops the run, and a
// 2-week run in calendar mode. Everything a test creates is named
// "E2E Run" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const RUN = `#${M}-run`;

interface Ctx {
  heroId: string;
  heroUuid: string;
  facilityId: string;
  swordUuid: string;
}

let gm: Visitor;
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

async function waitFor(
  page: Page,
  script: string,
  arg: unknown = null,
): Promise<void> {
  await expect
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 30_000 })
    .toBe(true);
}

const CLEAN = `
  for (const id of ["${M}-run", "${M}-console"]) await foundry.applications.instances.get(id)?.close();
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Run"))) await a.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Run"))) await i.delete();
`;

/** The hero, its bastion actor and the Smithy. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const smithy = hero.items.get(arg.facilityId);
`;

/** Queues one craft order of the sword in the Smithy's week plan. */
const queueSword = (gold: number) => `
  ${STATE}
  await hero.setFlag("${M}", "weekPlan." + arg.facilityId, {
    queue: [{ id: "q1", activityId: "dnd5eFacOrder000", order: "craft",
      config: { costs: { days: 7, gold: ${String(gold)} }, craft: { item: arg.swordUuid } },
      label: "Craft: E2E Run Sword" }],
    repeat: [],
  });
`;

/** Opens the console, then "Play through weeks", and plays `weeks`. */
async function play(weeks: number): Promise<void> {
  await evaluate(gm.page, `game.modules.get("${M}").api.bastion.console();`);
  await gm.page.locator(`[data-ib-console='run']`).click();
  const weeksField = gm.page.locator(`${RUN} [name='weeks']`);
  await expect(weeksField).toBeVisible({ timeout: 15_000 });
  await weeksField.fill(String(weeks));
  await weeksField.dispatchEvent("change");
  await gm.page
    .locator(`${RUN} [data-ib-run='play']`)
    .filter({ hasText: `Play ${String(weeks)} week` })
    .click();
}

interface Outcome {
  sword: number;
  paid: boolean;
  plan: unknown;
  turn: number;
  time: number;
  events: number;
  summary: string;
  dnd5eCards: number;
}

/** What a run left: the delivered sword, its cost, the turns, the cards. */
function outcome(messagesBefore: number): Promise<Outcome> {
  return evaluate<Outcome>(
    gm.page,
    `${STATE}
    const room = storage.items.find((i) => i.type === "container" && i.name === "E2E Run Smithy");
    const sword = storage.items.find((i) => i.name === "E2E Run Sword" && i.system.container === room?.id);
    const fresh = game.messages.contents.slice(arg.messages);
    const mine = (card) => fresh.filter((m) => m.getFlag("${M}", "card") === card && m.getFlag("${M}", "actorUuid") === arg.heroUuid);
    return {
      sword: sword?.system.quantity ?? 0,
      paid: Object.values(storage.getFlag("${M}", "ledger") ?? {}).some((e) => e.amountGp === 10 && e.status === "paid"),
      plan: hero.getFlag("${M}", "weekPlan")?.[arg.facilityId] ?? null,
      turn: storage.getFlag("${M}", "turn")?.index ?? 0,
      time: game.time.worldTime,
      events: mine("event").length,
      summary: mine("run-summary")[0]?.content ?? "",
      dnd5eCards: fresh.filter((m) => m.type === "bastionTurn").length,
    };`,
    { ...ctx, messages: messagesBefore },
  );
}

/** "Confirm event effects" as it was; this spec tests events' effects. */
let confirm: unknown;

/** Events apply at once here; event-confirm.spec.ts holds them. */
async function confirmOff(page: Page): Promise<void> {
  confirm = await evaluate(
    page,
    `const was = game.settings.get("${M}", "confirmEvents");
    await game.settings.set("${M}", "confirmEvents", false);
    return was;`,
  );
}

const confirmBack = (page: Page): Promise<unknown> =>
  evaluate(
    page,
    `await game.settings.set("${M}", "confirmEvents", arg);`,
    confirm,
  );

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  await confirmOff(gm.page);
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    // Every die rolls its highest face on this page (0.001 is the top
    // face): each Bastion Event is 100, Treasure, a Rare magic item left
    // to the GM, so nothing shuts the Smithy.
    globalThis.__e2eUniform ??= CONFIG.Dice.randomUniform;
    CONFIG.Dice.randomUniform = () => 0.001;
    // Priced so that dnd5e's rule (half the price) makes the craft 10 gp.
    const sword = await Item.create({ name: "E2E Run Sword", type: "weapon",
      system: { price: { value: 20, denomination: "gp" } } });
    const hero = await Actor.create({ name: "E2E Run Hero", type: "character", system: { currency: { gp: 500 } } });
    // dnd5e moves facilities with the calendar from level 5.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Run Fighter", type: "class", system: { levels: 5 } }]);
    const [facility] = await hero.createEmbeddedDocuments("Item", [{
      name: "E2E Run Smithy", type: "facility",
      system: { type: { value: "special", subtype: "smithy" }, order: "craft", building: { built: true }, size: "roomy" },
    }]);
    return { heroId: hero.id, heroUuid: hero.uuid, facilityId: facility.id, swordUuid: sword.uuid };`,
  );
  await waitFor(
    gm.page,
    `return !!game.actors.get(arg.heroId)?.getFlag("${M}", "bastionActor");`,
    ctx,
  );
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `${CLEAN}
    if (globalThis.__e2eUniform) CONFIG.Dice.randomUniform = globalThis.__e2eUniform;`,
  );
  await confirmBack(gm.page);
  await gm.close();
});

test("a 3-week run delivers a queued craft and rolls the Maintain events", async () => {
  // Arrange
  const before = await evaluate<{
    time: number;
    turn: number;
    messages: number;
  }>(
    gm.page,
    `${queueSword(10)}
    return { time: game.time.worldTime, turn: storage.getFlag("${M}", "turn")?.index ?? 0, messages: game.messages.size };`,
    ctx,
  );

  // Act
  await play(3);

  // Assert
  await expect(gm.page.locator(RUN)).toContainText("Done: 3 week(s) played", {
    timeout: 60_000,
  });
  const after = await outcome(before.messages);
  expect(after).toMatchObject({
    sword: 1,
    paid: true,
    plan: null,
    turn: before.turn + 3,
    time: before.time,
    events: 2,
    dnd5eCards: 0,
  });
  expect(after.summary).toContain("3 week(s) played");
  expect(after.summary).toContain("Craft: E2E Run Sword");
  expect(gm.errors).toEqual([]);
});

test("an order nobody can pay for stops the run and asks", async () => {
  // Arrange: no coins anywhere, and a 50 gp order queued
  await evaluate(
    gm.page,
    `${queueSword(50)}
    await hero.update({ "system.currency.gp": 0 });
    await storage.update({ "system.currency": { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 } });`,
    ctx,
  );

  // Act
  await play(2);
  const dialog = gm.page
    .locator(".application.dialog")
    .filter({ hasText: "The run stopped" });
  await expect(dialog).toContainText("can't pay 50 gp", { timeout: 30_000 });
  await dialog.locator("button[data-action='stop']").click();

  // Assert
  await expect(gm.page.locator(RUN)).toContainText("Stopped after 0 week(s)", {
    timeout: 30_000,
  });
  const left = await evaluate<{ queued: number; awaiting: boolean }>(
    gm.page,
    `${STATE}
    const waits = Object.values(storage.getFlag("${M}", "ledger") ?? {}).some(
      (e) => e.facilityId === smithy.id && e.source === "order" && e.status === "awaiting");
    return { queued: hero.getFlag("${M}", "weekPlan")?.[arg.facilityId]?.queue.length ?? 0,
      awaiting: waits };`,
    ctx,
  );
  expect(left).toEqual({ queued: 1, awaiting: false });
});

test("a 21-day jump of the clock offers 3 weeks, played without moving it again", async () => {
  // Arrange
  const before = await evaluate<{ turn: number }>(
    gm.page,
    `${STATE}
    // Coins back and nothing queued: these weeks only Maintain.
    await hero.update({ "system.currency.gp": 500 });
    await hero.unsetFlag("${M}", "weekPlan");
    return { turn: storage.getFlag("${M}", "turn")?.index ?? 0 };`,
    ctx,
  );

  // Act: the GM moves the clock outside a run
  await evaluate(gm.page, `await game.time.advance(21 * 86400);`);
  const window = gm.page.locator(RUN);
  await expect(window).toContainText(
    "The clock moved 21 day(s) outside a run.",
    {
      timeout: 15_000,
    },
  );
  const after = await evaluate<{ time: number }>(
    gm.page,
    `return { time: game.time.worldTime };`,
  );
  await expect(window.locator("[name='weeks']")).toHaveValue("3");
  await window.locator("[data-ib-run='play']").click();

  // Assert
  await expect(window).toContainText("Done: 3 week(s) played", {
    timeout: 60_000,
  });
  const played = await evaluate<{ turn: number; time: number }>(
    gm.page,
    `${STATE} return { turn: storage.getFlag("${M}", "turn")?.index ?? 0, time: game.time.worldTime };`,
    ctx,
  );
  expect(played).toEqual({ turn: before.turn + 3, time: after.time });
  expect(gm.errors).toEqual([]);
});

test("a 2-week run in calendar mode moves the clock and delivers", async () => {
  // Arrange: calendar mode on, and the sword queued again
  const before = await evaluate<{
    time: number;
    turn: number;
    calendar: unknown;
  }>(
    gm.page,
    `${queueSword(10)}
    for (const i of storage.items.filter((i) => i.name === "E2E Run Sword")) await i.delete();
    const calendar = game.settings.get("dnd5e", "calendarConfig");
    const plain = calendar.toObject?.() ?? calendar;
    await game.settings.set("dnd5e", "calendarConfig", { ...plain, enabled: true });
    return { time: game.time.worldTime, turn: storage.getFlag("${M}", "turn")?.index ?? 0, calendar: plain };`,
    ctx,
  );

  try {
    // Act
    await play(2);

    // Assert
    await expect(gm.page.locator(RUN)).toContainText("Done: 2 week(s) played", {
      timeout: 60_000,
    });
    const after = await evaluate<{ sword: number; turn: number; days: number }>(
      gm.page,
      `${STATE}
      const sword = storage.items.find((i) => i.name === "E2E Run Sword");
      return { sword: sword?.system.quantity ?? 0, turn: storage.getFlag("${M}", "turn")?.index ?? 0,
        days: (game.time.worldTime - arg.time) / 86400 };`,
      { ...ctx, time: before.time },
    );
    expect(after).toEqual({ sword: 1, turn: before.turn + 2, days: 14 });
    expect(gm.errors).toEqual([]);
  } finally {
    await evaluate(
      gm.page,
      `await game.settings.set("dnd5e", "calendarConfig", arg);`,
      before.calendar,
    );
  }
});
