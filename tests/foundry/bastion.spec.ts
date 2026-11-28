// A bastion run end to end in this project's Foundry world, as the GM:
// the bastion actor appears, finished work is delivered to the room's
// container, costs are paid or wait, and the crafting limits refuse.
// Everything a test creates is named "E2E" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";

/** The ids of what the tests create. */
interface Ctx {
  heroId: string;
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
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 15_000 })
    .toBe(true);
}

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `
    for (const a of game.actors.filter((a) => a.name.startsWith("E2E"))) await a.delete();
    for (const i of game.items.filter((i) => i.name.startsWith("E2E"))) await i.delete();
    const sword = await Item.create({ name: "E2E Sword", type: "weapon", system: { price: { value: 15, denomination: "gp" } } });
    const hero = await Actor.create({ name: "E2E Hero", type: "character", system: { currency: { gp: 500 } } });
    const [facility] = await hero.createEmbeddedDocuments("Item", [{
      name: "E2E Smithy", type: "facility",
      system: { type: { value: "special", subtype: "smithy" }, order: "craft", building: { built: true }, size: "roomy" },
    }]);
    return { heroId: hero.id, facilityId: facility.id, swordUuid: sword.uuid };
    `,
  );
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `
    for (const a of game.actors.filter((a) => a.name.startsWith("E2E"))) await a.delete();
    for (const i of game.items.filter((i) => i.name.startsWith("E2E"))) await i.delete();
    `,
  );
  await gm.close();
});

/** The bastion actor of the test hero, through the module's pointer. */
/** Whether the Smithy's order waits for payment, by the bastion's ledger. */
const WAITS = `Object.values(storage.getFlag("${M}", "ledger") ?? {}).some(
  (e) => e.facilityId === arg.facilityId && e.source === "order" && e.status === "awaiting")`;

const STORAGE = `
  const hero = game.actors.get(arg.heroId);
  const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
`;

test("adding a facility gives the character a bastion actor with a room container", async () => {
  await waitFor(
    gm.page,
    `${STORAGE}
    return !!storage && storage.type === "group"
      && storage.items.some((i) => i.type === "container" && i.name === "E2E Smithy");`,
    ctx,
  );
});

test("a finished craft order is delivered into the room's container", async () => {
  // Arrange: a craft order of two swords, one turn from done. Set as
  // issuing it would, an Orders turn: ending it rolls no random event,
  // which could shut the Smithy down for the next test.
  await evaluate(
    gm.page,
    `${STORAGE}
     const f = hero.items.get(arg.facilityId);
     await f.update({ "system.progress": { value: 0, max: 7, order: "craft" },
                      "system.craft": { item: arg.swordUuid, quantity: 2 } });
     // As if the GM's client had recorded it: set by hand, the check before
     // the advance would hold it for the GM.
     await storage.setFlag("${M}", "orderRecords." + f.id, { entryId: null, order: "craft",
       craftItem: arg.swordUuid, quantity: 2, buildingSize: null, size: f.system.size ?? "", trade: null, days: 7,
       costGp: 0, recruit: null, issuedAt: game.time.worldTime, by: game.user.id });
     await storage.setFlag("${M}", "turnRecord", { mode: "orders", eventRolled: false, idleTurns: 0 });`,
    ctx,
  );

  // Act
  await evaluate(
    gm.page,
    `await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId), { duration: 7 });`,
    ctx,
  );

  // Assert
  await waitFor(
    gm.page,
    `${STORAGE}
    const room = storage.items.find((i) => i.type === "container" && i.name === "E2E Smithy");
    const sword = storage.items.find((i) => i.name === "E2E Sword");
    return sword?.system.quantity === 2 && sword.system.container === room.id;`,
    ctx,
  );
  const claimed = await evaluate<boolean>(
    gm.page,
    `const card = game.messages.contents.findLast((m) => m.type === "bastionTurn");
     return card?.system.items.every((i) => i.claimed) ?? false;`,
  );
  expect(claimed).toBe(true);
});

/** Issues a craft order through dnd5e's activity, without its dialog. */
const ISSUE = `
  const hero = game.actors.get(arg.heroId);
  const f = hero.items.get(arg.facilityId);
  const activity = f.system.activities.find((a) => a.type === "order" && a.order === "craft");
  return !!(await activity.use(
    { costs: { days: 7, gold: arg.gold }, craft: { item: arg.item ?? arg.swordUuid, quantity: 1 } },
    { configure: false }, {}));
`;

test("an order the owner can afford is paid when issued", async () => {
  // Act
  const issued = await evaluate<boolean>(gm.page, ISSUE, { ...ctx, gold: 50 });

  // Assert
  expect(issued).toBe(true);
  await waitFor(
    gm.page,
    `${STORAGE}
    const f = hero.items.get(arg.facilityId);
    const entries = Object.values(storage.getFlag("${M}", "ledger") ?? {});
    return hero.system.currency.gp === 450 && f.system.progress.paid === true
      && entries.some((e) => e.amountGp === 50 && e.status === "paid");`,
    ctx,
  );
  const cardPaid = await evaluate<boolean>(
    gm.page,
    `return game.messages.contents.findLast((m) => m.type === "bastionOrder")?.system.costs.paid ?? false;`,
  );
  expect(cardPaid).toBe(true);
});

test("an order nobody can pay for waits, makes no progress, and resumes once paid", async () => {
  // Arrange: finish the previous order, then empty every purse
  await evaluate(
    gm.page,
    `${STORAGE}
    await dnd5e.bastion.advanceAllFacilities(hero, { duration: 7 });
    await hero.update({ "system.currency.gp": 0 });
    await storage.update({ "system.currency.gp": 0 });`,
    ctx,
  );

  // Act: issue, then let a week pass
  await evaluate(gm.page, ISSUE, { ...ctx, gold: 80 });
  await waitFor(gm.page, `${STORAGE} return ${WAITS};`, ctx);
  await evaluate(
    gm.page,
    `await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId), { duration: 7 });`,
    ctx,
  );
  const progress = await evaluate<number>(
    gm.page,
    `return game.actors.get(arg.heroId).items.get(arg.facilityId).system.progress.value;`,
    ctx,
  );

  // Assert: frozen, and paying from the order card releases it
  expect(progress).toBe(0);
  await evaluate(
    gm.page,
    `await game.actors.get(arg.heroId).update({ "system.currency.gp": 100 });`,
    ctx,
  );
  const clicked = await evaluate<boolean>(
    gm.page,
    `const card = game.messages.contents.findLast((m) => m.type === "bastionOrder");
     const button = document.querySelector(
       \`#chat [data-message-id="\${card.id}"] [data-ib-action="pay"]\`);
     button?.click();
     return !!button;`,
  );
  expect(clicked).toBe(true);
  await waitFor(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     const f = hero.items.get(arg.facilityId);
     const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
     return hero.system.currency.gp === 20 && !(${WAITS}) && f.system.progress.paid === true;`,
    ctx,
  );
});

test("the crafting limits refuse a Rare magic item", async () => {
  // Arrange: free the room, and make a rare magic sword
  const rareUuid = await evaluate<string>(
    gm.page,
    `const f = game.actors.get(arg.heroId).items.get(arg.facilityId);
     await f.update({ "system.progress": { value: 0, max: null, order: "", paid: false } });
     const rare = await Item.create({ name: "E2E Rare Sword", type: "weapon",
       system: { rarity: "rare", properties: ["mgc"] } });
     return rare.uuid;`,
    ctx,
  );

  // Act
  const issued = await evaluate<boolean>(gm.page, ISSUE, {
    ...ctx,
    gold: 0,
    item: rareUuid,
  });

  // Assert
  expect(issued).toBe(false);
  const order = await evaluate<string>(
    gm.page,
    `return game.actors.get(arg.heroId).items.get(arg.facilityId).system.progress.order;`,
    ctx,
  );
  expect(order).toBe("");
  expect(gm.errors).toEqual([]);
});

test("the crafting limits read a compendium item without loading it", async () => {
  // Arrange: a Rare item from dnd5e's own compendium, through its index only
  const rareUuid = await evaluate<string | null>(
    gm.page,
    `const pack = game.packs.get("dnd5e.items");
     const index = await pack.getIndex();
     return index.find((e) => e.system?.rarity === "rare")?.uuid ?? null;`,
  );
  expect(rareUuid).not.toBeNull();

  // Act
  const issued = await evaluate<boolean>(gm.page, ISSUE, {
    ...ctx,
    gold: 0,
    item: rareUuid,
  });

  // Assert: refused for its rarity, not because it couldn't be read
  expect(issued).toBe(false);
  const notices = await evaluate<string>(
    gm.page,
    `return document.querySelector("#notifications")?.textContent ?? "";`,
  );
  expect(notices).toContain("common, uncommon");
  expect(notices).not.toContain("couldn't read");
});
