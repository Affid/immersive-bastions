// Payments on the GM's client, end to end with a GM and a player in two
// browsers: the rules set an order's price whatever was typed, players
// see their bastion but change it only through the GM's client, the
// check before an advance holds a changed order, goods are taken out of
// storage through the GM, nothing that costs works with no GM online,
// and a world written the old way is migrated at the GM's login.
// Everything a test creates is named "E2E Pay" and deleted afterwards.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";

interface Ctx {
  heroId: string;
  heroUuid: string;
  smithyId: string;
  libraryId: string;
  swordUuid: string;
  plateUuid: string;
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
  await game.settings.set("${M}", "paymentTiming", "issue");
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Pay"))) await a.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Pay"))) await i.delete();
`;

/** The hero, its bastion actor, its rooms and the bastion's ledger. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const smithy = hero.items.get(arg.smithyId);
  const ledger = Object.values(storage?.getFlag("${M}", "ledger") ?? {});
`;

/** Issues a craft in the Smithy through dnd5e's own use, with typed numbers. */
const CRAFT = `
  const f = game.actors.get(arg.heroId).items.get(arg.smithyId);
  const a = f.system.activities.find((x) => x.type === "order" && x.order === "craft");
  const r = await a.use({ costs: { days: arg.days, gold: arg.gold },
    craft: { item: arg.item, quantity: 1 } }, { configure: false }, {});
  return !!r;
`;

/** Finishes what the hero's rooms run, at a new world time. */
const FINISH = `
  await game.time.advance(3600);
  await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId), { duration: 60, turn: false });
`;

/** Costs due on completion; the swapped craft let go and its room cleared. */
const PAY_ON_COMPLETION = `${STATE}
    await game.settings.set("${M}", "paymentTiming", "completion");
    // The swapped craft's cost is let go, and the room cleared.
    for (const e of ledger.filter((e) => e.status === "awaiting"))
      await storage.setFlag("${M}", "ledger." + e.id, { ...e, status: "waived" });
    await smithy.update({ "system.progress": { value: 0, max: null, order: "" } });
    await storage.unsetFlag("${M}", "orderHolds");
    await hero.update({ "system.currency.gp": 100 });`;

async function join(browser: Browser): Promise<void> {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const sword = await Item.create({ name: "E2E Pay Sword", type: "weapon",
      ownership: { default: 2 }, system: { price: { value: 15, denomination: "gp" } } });
    const plate = await Item.create({ name: "E2E Pay Plate", type: "equipment",
      ownership: { default: 2 }, system: { type: { value: "heavy" }, price: { value: 1500, denomination: "gp" } } });
    const hero = await Actor.create({ name: "E2E Pay Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 100 } } });
    const [smithy, library] = await hero.createEmbeddedDocuments("Item", [
      { name: "E2E Pay Smithy", type: "facility", system: { type: { value: "special", subtype: "smithy" },
        order: "craft", building: { built: true }, size: "roomy" } },
      { name: "E2E Pay Library", type: "facility", system: { type: { value: "special", subtype: "library" },
        order: "research", building: { built: true }, size: "roomy" } },
    ]);
    const byName = (n) => [smithy, library].find((f) => f.name === n);
    return { heroId: hero.id, heroUuid: hero.uuid, smithyId: byName("E2E Pay Smithy").id,
      libraryId: byName("E2E Pay Library").id, swordUuid: sword.uuid, plateUuid: plate.uuid };
    `,
  );
  await waitFor(gm.page, `${STATE} return !!storage;`, ctx);
  player = await joinWorld(browser, "Player1");
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  await join(browser);
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("a player's craft costs what the rules say, whatever was typed", async () => {
  // Act: 0 gp and 1 day typed for a 15 gp sword
  const issued = await evaluate<boolean>(player.page, CRAFT, {
    ...ctx,
    item: ctx.swordUuid,
    gold: 0,
    days: 1,
  });

  // Assert: half the price and dnd5e's days, paid from the hero's coins
  expect(issued).toBe(true);
  await waitFor(
    gm.page,
    `${STATE}
    const card = game.messages.contents.findLast((m) => m.type === "bastionOrder");
    return hero.system.currency.gp === 93 && smithy.system.progress.max === 2
      && card.system.costs.gold === 7 && card.system.costs.days === 2
      && ledger.some((e) => e.amountGp === 7 && e.status === "paid");`,
    ctx,
  );
  expect(player.errors).toEqual([]);
});

test("the player sees the bastion's purse and storage, but can't change them", async () => {
  // Act: an update straight from the player's page
  const seen = await evaluate<{ observer: boolean; owner: boolean }>(
    player.page,
    `${STATE}
    await storage.update({ "system.currency.gp": 999 }).catch(() => undefined);
    return { observer: storage.testUserPermission(game.user, "OBSERVER"), owner: storage.isOwner };`,
    ctx,
  );

  // Assert: refused by Foundry, the purse as it was
  expect(seen).toEqual({ observer: true, owner: false });
  const gp = await evaluate<number>(
    gm.page,
    `${STATE} return storage.system.currency.gp;`,
    ctx,
  );
  expect(gp).toBe(0);
});

test("an order waiting for payment is paid from its card through the GM", async () => {
  // Arrange: finish the first craft, then leave nothing to pay with
  await evaluate(gm.page, FINISH, ctx);
  await evaluate(
    gm.page,
    `${STATE} await hero.update({ "system.currency.gp": 0 });`,
    ctx,
  );
  await evaluate(player.page, CRAFT, {
    ...ctx,
    item: ctx.swordUuid,
    gold: 7,
    days: 2,
  });
  await waitFor(
    gm.page,
    `${STATE} return ledger.some((e) => e.status === "awaiting" && e.facilityId === arg.smithyId);`,
    ctx,
  );
  await evaluate(
    gm.page,
    `${STATE} await hero.update({ "system.currency.gp": 50 });`,
    ctx,
  );

  // Act: the player presses Pay on the order card
  await waitFor(
    player.page,
    `const card = game.messages.contents.findLast((m) => m.type === "bastionOrder");
     const button = document.querySelector(
       \`#chat [data-message-id="\${card.id}"] [data-ib-action="pay"]\`);
     button?.click();
     return !!button;`,
  );

  // Assert
  await waitFor(
    gm.page,
    `${STATE}
    return hero.system.currency.gp === 43
      && !ledger.some((e) => e.status === "awaiting" && e.facilityId === arg.smithyId);`,
    ctx,
  );
});

test("a craft swapped after it was recorded is held, and Accept charges the rules' price", async () => {
  // Arrange: the owner changes the item on their own facility
  await evaluate(
    player.page,
    `await game.actors.get(arg.heroId).items.get(arg.smithyId)
       .update({ "system.craft.item": arg.plateUuid });`,
    ctx,
  );

  // Act: a week passes
  await evaluate(
    gm.page,
    `await game.time.advance(3600);
     await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId), { duration: 7, turn: false });`,
    ctx,
  );

  // Assert: held, no progress, and the GMs have a card to decide
  await waitFor(
    gm.page,
    `${STATE}
    const hold = storage.getFlag("${M}", "orderHolds")?.[arg.smithyId];
    return hold?.reason === "changed" && smithy.system.progress.value === 0;`,
    ctx,
  );
  await waitFor(
    gm.page,
    `const card = game.messages.contents.findLast((m) => m.getFlag("${M}", "card") === "hold");
     const button = card && document.querySelector(
       \`#chat [data-message-id="\${card.id}"] [data-ib-action="accept"]\`);
     button?.click();
     return !!button;`,
  );
  await waitFor(
    gm.page,
    `${STATE}
    return !storage.getFlag("${M}", "orderHolds")?.[arg.smithyId]
      && ledger.some((e) => e.amountGp === 750 && e.status === "awaiting");`,
    ctx,
  );
});

test("an item dropped from storage onto the character moves through the GM", async () => {
  // Arrange: a gem in the bastion's general storage
  const gemUuid = await evaluate<string>(
    gm.page,
    `${STATE}
    const [gem] = await storage.createEmbeddedDocuments("Item", [{ name: "E2E Pay Gem", type: "loot" }]);
    return gem.uuid;`,
    ctx,
  );

  // Act: the player's drop, as the sheet reports it
  const stopped = await evaluate<boolean>(
    player.page,
    `const hero = game.actors.get(arg.heroId);
     return Hooks.call("dropActorSheetData", hero, hero.sheet, { type: "Item", uuid: arg.gemUuid }) === false;`,
    { ...ctx, gemUuid },
  );

  // Assert: moved, not copied
  expect(stopped).toBe(true);
  await waitFor(
    gm.page,
    `${STATE}
    return hero.items.some((i) => i.name === "E2E Pay Gem")
      && !storage.items.some((i) => i.name === "E2E Pay Gem");`,
    ctx,
  );
});

test("results paid on completion are locked on the bastion until paid", async () => {
  // Arrange: a fresh craft, its cost due when it completes
  await evaluate(gm.page, PAY_ON_COMPLETION, ctx);
  await evaluate(player.page, CRAFT, {
    ...ctx,
    item: ctx.swordUuid,
    gold: 0,
    days: 1,
  });
  await waitFor(
    gm.page,
    `${STATE} return ledger.some((e) => e.status === "locked" && e.facilityId === arg.smithyId);`,
    ctx,
  );

  // Act: it completes, then the player pays from the locked card
  await evaluate(gm.page, FINISH, ctx);
  await waitFor(
    gm.page,
    `${STATE} return !!storage.getFlag("${M}", "lockedResults")?.[arg.smithyId];`,
    ctx,
  );
  await waitFor(
    player.page,
    `const card = game.messages.contents.findLast((m) => m.getFlag("${M}", "card") === "locked");
     const button = card && document.querySelector(
       \`#chat [data-message-id="\${card.id}"] [data-ib-action="pay"]\`);
     button?.click();
     return !!button;`,
  );

  // Assert: paid and delivered into the Smithy's container
  await waitFor(
    gm.page,
    `${STATE}
    const room = storage.items.find((i) => i.type === "container" && i.name === "E2E Pay Smithy");
    return !storage.getFlag("${M}", "lockedResults")?.[arg.smithyId]
      && storage.items.some((i) => i.name === "E2E Pay Sword" && i.system.container === room?.id);`,
    ctx,
  );
  await evaluate(
    gm.page,
    `await game.settings.set("${M}", "paymentTiming", "issue");`,
  );
});

test("with no GM online, costly orders and Maintain say so; a free order works", async ({
  browser,
}) => {
  // Arrange: the GM leaves
  await gm.close();
  await waitFor(player.page, `return !game.users.activeGM;`);

  // Act
  const craft = await evaluate<boolean>(player.page, CRAFT, {
    ...ctx,
    item: ctx.swordUuid,
    gold: 7,
    days: 2,
  });
  const maintain = await evaluate<string>(
    player.page,
    `return game.modules.get("${M}").api.bastion.maintain(arg.heroUuid);`,
    ctx,
  );
  const research = await evaluate<boolean>(
    player.page,
    `const f = game.actors.get(arg.heroId).items.get(arg.libraryId);
     const a = f.system.activities.find((x) => x.type === "order" && x.order === "research");
     return !!(await a.use({ costs: { days: 7, gold: 0 } }, { configure: false }, {}));`,
    ctx,
  );

  // Assert
  expect(craft).toBe(false);
  expect(maintain).toBe("no-gm");
  expect(research).toBe(true);

  // The GM comes back for the next test.
  const gmPage = await joinWorld(browser, "Gamemaster");
  gm = gmPage;
});

test("a bastion written the old way is migrated when the GM logs in", async () => {
  // Arrange: schema 1, the player Owner, a plan and locked results where they used to be
  await evaluate(
    gm.page,
    `${STATE}
    const playerId = game.users.getName("Player1").id;
    const library = hero.items.get(arg.libraryId);
    await storage.setFlag("${M}", "ledger.old1", { id: "old1", facilityId: library.id,
      source: "order", order: "research", amountGp: 5, status: "locked", createdAt: 1 });
    await library.setFlag("${M}", "lockedBatch", { items: [{ uuid: arg.swordUuid, quantity: 1 }],
      ledgerId: "old1", completedAt: 1 });
    await storage.update({ ownership: { [playerId]: 3 },
      "flags.${M}.schemaVersion": 1,
      "flags.${M}.weekPlan": { [arg.smithyId]: { queue: [], repeat: [] } } });`,
    ctx,
  );

  // Act
  await gm.page.reload();
  await gm.page.waitForFunction(
    () => (globalThis as { game?: { ready?: boolean } }).game?.ready === true,
  );

  // Assert
  await waitFor(
    gm.page,
    `${STATE}
    const playerId = game.users.getName("Player1").id;
    return storage.getFlag("${M}", "schemaVersion") === 2 && storage.ownership[playerId] === 2
      && !!storage.getFlag("${M}", "lockedResults")?.[arg.libraryId]
      && !hero.items.get(arg.libraryId).getFlag("${M}", "lockedBatch")
      && !!hero.getFlag("${M}", "weekPlan")?.[arg.smithyId]
      && !storage.getFlag("${M}", "weekPlan");`,
    ctx,
  );
});
