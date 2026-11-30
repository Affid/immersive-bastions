// The adoption wizard, end to end. A GM tab with this module's files
// blocked builds a bastion dnd5e ran alone: a finished craft never paid
// (its Dagger claimed into the inventory), a craft paid the dnd5e way, an
// unpaid craft, a harvest, staff placed by hand. Then the GM logs in with
// the module: one card instead of a card per held room; the wizard opens
// from it with the rules' defaults; Apply records the paid room as paid,
// makes the unpaid one wait with the module's Pay on dnd5e's card, lets
// the old card go, links the staff and types the Garden, whose harvest is
// then recorded, while an NPC the player wrote into their own slots later
// starts on "Leave"; the paid room moves and the unpaid one waits; a
// linked hireling stays when its room goes; opened again, only that NPC
// waits; a player who loses the character loses its bastion and staff.
// Facilities are made by hand; "Confirm event effects" is off while it
// runs. Everything is named "E2E Adopt" and deleted afterwards.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { joinWithoutModule, joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";

interface Ctx {
  heroId: string;
  heroUuid: string;
  playerId: string;
  smithyId: string;
  labId: string;
  gardenId: string;
  daggerCard: string;
  swordCard: string;
  fireCard: string;
  barrackId: string;
  annId: string;
  boId: string;
  guardId: string;
}

/** An NPC a player writes into their own slots after the first meeting. */
let villain = "";

let gm: Visitor;
let player: Visitor;
let ctx: Ctx;
let confirm: unknown;
let started = 0;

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
  arg: unknown = ctx,
): Promise<void> {
  await expect
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 30_000 })
    .toBe(true);
}

const CLEAN = `
  const gone = async (doc) => { if (doc.collection?.get(doc.id)) await doc.delete().catch(() => {}); };
  for (const m of game.messages.filter((m) => m.timestamp >= (arg?.since ?? Infinity))) await gone(m);
  for (const a of game.actors.filter((a) => a.name.includes("E2E Adopt"))) await gone(a);
`;

/** Built with dnd5e alone, in the tab without the module. */
const NATIVE = `
  const playerId = game.users.getName("Player1").id;
  const hero = await Actor.create({ name: "E2E Adopt Hero", type: "character",
    ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 1000 } } });
  await hero.createEmbeddedDocuments("Item", [{ name: "E2E Adopt Fighter", type: "class", system: { levels: 9 } }]);
  const room = (name, subtype, order, extra = {}) => ({ name, type: "facility", system: {
    type: { value: "special", subtype }, building: { built: true }, size: "roomy", order, ...extra } });
  await hero.createEmbeddedDocuments("Item", [
    room("E2E Adopt Smithy", "smithy", "craft", { hirelings: { value: [], max: 2 } }),
    room("E2E Adopt Laboratory", "laboratory", "craft", { hirelings: { value: [], max: 1 } }),
    room("E2E Adopt Garden", "garden", "harvest", { hirelings: { value: [], max: 1 } }),
    room("E2E Adopt Barrack", "barrack", "recruit", { hirelings: { value: [], max: 1 }, defenders: { value: [], max: 12 } }),
  ]);
  const f = (n) => hero.items.getName("E2E Adopt " + n);
  const npc = (name) => Actor.create({ name, type: "npc" });
  const [ann, bo, guard, captain] = await Promise.all(
    ["E2E Adopt Ann", "E2E Adopt Bo", "E2E Adopt Guard", "E2E Adopt Captain"].map(npc));
  await f("Smithy").update({ "system.hirelings.value": [ann.uuid] });
  await f("Garden").update({ "system.hirelings.value": [bo.uuid] });
  await f("Barrack").update({ "system.defenders.value": [guard.uuid, guard.uuid, captain.uuid] });
  const items = game.packs.get("dnd5e.items");
  const index = await items.getIndex();
  const uuid = (name) => items.getUuid(index.find((e) => e.name === name)._id);
  const use = async (name, order, config) => {
    const a = f(name).system.activities.find((x) => x.type === "order" && x.order === order);
    await a.use(config, { configure: false }, {});
    return game.messages.contents.filter((m) => m.type === "bastionOrder").at(-1).id;
  };
  // A craft never paid, finished; its Dagger claimed from dnd5e's card.
  const daggerCard = await use("Smithy", "craft", { costs: { days: 1, gold: 1 }, craft: { item: uuid("Dagger"), quantity: 1 } });
  const turn = await dnd5e.bastion.advanceAllFacilities(hero, { duration: 7 });
  const claim = turn.message.system.items[0];
  const source = (await fromUuid(claim.uuid)).toObject();
  await Item.implementation.create(source, { parent: hero, dnd5e: { bastionClaim: { index: 0, messageId: turn.message.id } } });
  // A craft paid the dnd5e way: coins taken, card and room marked.
  const swordCard = await use("Smithy", "craft", { costs: { days: 7, gold: 8 }, craft: { item: uuid("Longsword"), quantity: 1 } });
  await hero.update({ "system.currency.gp": 992 });
  await foundry.documents.modifyBatch([
    { action: "update", documentName: "ChatMessage", updates: [{ _id: swordCard, "system.costs.paid": true }] },
    { action: "update", documentName: "Item", parent: hero, updates: [{ _id: f("Smithy").id, "system.progress.paid": true }] },
  ]);
  const fireCard = await use("Laboratory", "craft", { costs: { days: 7, gold: 25 }, craft: { item: uuid("Alchemist's Fire"), quantity: 1 } });
  await use("Garden", "harvest", { costs: { days: 7, gold: 0 }, craft: { item: uuid("Rations"), quantity: 100 } });
  await dnd5e.bastion.advanceAllFacilities(hero, { duration: 3, summary: "auto" });
  return { heroId: hero.id, heroUuid: hero.uuid, playerId,
    smithyId: f("Smithy").id, labId: f("Laboratory").id, gardenId: f("Garden").id,
    barrackId: f("Barrack").id,
    daggerCard, swordCard, fireCard, annId: ann.id, boId: bo.id, guardId: guard.id };
`;

const STATE = `
  const hero = game.actors.get(arg.heroId);
  const bastion = game.actors.get(hero?.getFlag("${M}", "bastionActor") ?? "");
  const holds = bastion?.getFlag("${M}", "orderHolds") ?? {};
  const records = bastion?.getFlag("${M}", "orderRecords") ?? {};
  const ledger = Object.values(bastion?.getFlag("${M}", "ledger") ?? {});
  const card = (id) => game.messages.get(id);
`;

const WINDOW = `#${M}-adoption`;

/** A decision's list in the wizard. */
const list = (page: Page, ...parts: string[]) =>
  page.locator(`${WINDOW} select[name="${parts.join("|")}"]`);

async function buildNative(browser: Browser): Promise<Ctx> {
  const page = await joinWithoutModule(browser, "Gamemaster");
  try {
    return await evaluate<Ctx>(page, NATIVE);
  } finally {
    await page.context().close();
  }
}

test.beforeAll(async ({ browser }) => {
  // Settings first, with the module; then dnd5e alone builds the bastion.
  const setup = await joinWorld(browser, "Gamemaster");
  started = await evaluate<number>(setup.page, "return Date.now();");
  confirm = await evaluate(
    setup.page,
    `${CLEAN}
    const was = game.settings.get("${M}", "confirmEvents");
    await game.settings.set("${M}", "confirmEvents", false);
    return was;`,
    { since: Infinity },
  );
  await setup.close();
  ctx = await buildNative(browser);
  // The GM's login meets the bastion.
  gm = await joinWorld(browser, "Gamemaster");
  await waitFor(
    gm.page,
    `return game.messages.some((m) => m.getFlag("${M}", "card") === "adopt" && m.timestamp >= ${String(started)});`,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN, { since: started });
  await evaluate(
    gm.page,
    `await game.settings.set("${M}", "confirmEvents", arg);`,
    confirm,
  );
  await player.close();
  await gm.close();
});

test("the GM's login meets the bastion with one card, its costly rooms held", async () => {
  const seen = await evaluate<{ held: string[]; holdCards: number }>(
    gm.page,
    `${STATE}
    return { held: Object.keys(holds).sort(),
      holdCards: game.messages.filter((m) => m.getFlag("${M}", "card") === "hold" && m.timestamp >= ${String(started)}).length };`,
    ctx,
  );
  expect(seen.held).toEqual([ctx.smithyId, ctx.labId, ctx.gardenId].sort());
  expect(seen.holdCards).toBe(0);
  expect(gm.errors).toEqual([]);
});

test("the wizard opens from the card with the rules' defaults", async () => {
  // Arrange: the player writes the GM's villain into their own Barrack
  villain = await evaluate<string>(
    gm.page,
    `return (await Actor.create({ name: "E2E Adopt Villain", type: "npc" })).uuid;`,
  );
  await evaluate(
    player.page,
    `const barrack = game.actors.get(arg.heroId).items.get(arg.barrackId);
    await barrack.update({ "system.defenders.value": [...barrack.system.defenders.value, arg.villain] });`,
    { ...ctx, villain },
  );
  await waitFor(
    gm.page,
    `return game.actors.get(arg.heroId).items.get(arg.barrackId).system.defenders.value.includes(arg.villain);`,
    { ...ctx, villain },
  );

  // Act: the card's button
  const cardId = await evaluate<string>(
    gm.page,
    `return game.messages.filter((m) => m.getFlag("${M}", "card") === "adopt").at(-1).id;`,
  );
  await waitFor(
    gm.page,
    `const button = document.querySelector(
      '#chat [data-message-id="${cardId}"] [data-ib-action="adopt"]');
    button?.click();
    return !!button;`,
  );
  await expect(gm.page.locator(WINDOW)).toBeVisible();

  // Assert
  const hero = ctx.heroUuid;
  await expect(list(gm.page, "o", hero, ctx.smithyId, "craft")).toHaveValue(
    "paid",
  );
  await expect(list(gm.page, "o", hero, ctx.labId, "craft")).toHaveValue(
    "owner",
  );
  await expect(list(gm.page, "o", hero, ctx.gardenId, "harvest")).toHaveValue(
    "later",
  );
  await expect(list(gm.page, "c", hero, ctx.daggerCard)).toHaveValue("letGo");
  await expect(list(gm.page, "s", hero, `Actor.${ctx.annId}`)).toHaveValue(
    "link",
  );
  await expect(list(gm.page, "g", hero, ctx.gardenId, "0")).toHaveValue("food");
  // Placed after the module met the bastion: not suggested.
  await expect(list(gm.page, "s", hero, villain)).toHaveValue("leave");
});

test("Apply records, links and types as the lists say", async () => {
  // Act
  await gm.page.locator(`${WINDOW} button[type="submit"]`).click();

  // Assert: the books
  await waitFor(
    gm.page,
    `${STATE}
    const paid = ledger.find((e) => e.facilityId === arg.smithyId);
    const owed = ledger.find((e) => e.facilityId === arg.labId);
    const dagger = ledger.find((e) => card(arg.daggerCard)?.getFlag("${M}", "ledgerId") === e.id);
    return Object.keys(holds).length === 0
      && paid?.status === "paid" && paid.amountGp === 8
      && owed?.status === "awaiting" && owed.amountGp === 25
      && dagger?.status === "waived"
      && card(arg.fireCard)?.getFlag("${M}", "ledgerId") === owed.id
      && records[arg.gardenId]?.order === "harvest"
      && hero.items.get(arg.gardenId).getFlag("${M}", "gardenTypes")?.[0] === "food";`,
  );
  // dnd5e's Pay gave way to the module's on the waiting card.
  await waitFor(
    gm.page,
    `const card = document.querySelector('#chat [data-message-id="' + arg.fireCard + '"]');
    return !!card?.querySelector('[data-ib-action="pay"]')
      && !card.querySelector('[data-action="pay"]');`,
  );
  // The staff, linked: the player now owns Ann; the Guard is shared.
  await waitFor(
    gm.page,
    `${STATE}
    const ann = game.actors.get(arg.annId);
    return ann.getFlag("${M}", "role") === "hireling"
      && bastion.getFlag("${M}", "defenderActor") === arg.guardId;`,
  );
  await waitFor(
    player.page,
    `return game.actors.get(arg.annId)?.isOwner === true;`,
  );
});

test("the paid room moves on and the unpaid one waits", async () => {
  // Act: a day passes, no turn ends
  await evaluate(
    gm.page,
    `await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId), { duration: 1, turn: false, summary: false });`,
    ctx,
  );

  // Assert
  await waitFor(
    gm.page,
    `${STATE}
    const value = (id) => hero.items.get(id).system.progress.value;
    return value(arg.smithyId) === 4 && value(arg.labId) === 3;`,
  );
});

test("a linked hireling stays, as before, when its room goes", async () => {
  // Act: the Garden is given up
  await evaluate(
    gm.page,
    `await game.actors.get(arg.heroId).items.get(arg.gardenId).delete();`,
    ctx,
  );

  // Assert
  await waitFor(
    gm.page,
    `const bo = game.actors.get(arg.boId);
    return !!bo && bo.flags["${M}"] === undefined && bo.ownership[arg.playerId] === undefined;`,
  );
});

test("opened again, only the villain the GM left waits", async () => {
  // Act
  await evaluate(
    gm.page,
    `return game.modules.get("${M}").api.bastion.adopt();`,
  );

  // Assert
  await expect(gm.page.locator(WINDOW)).toBeVisible();
  const lists = gm.page.locator(`${WINDOW} select[name*="${ctx.heroUuid}"]`);
  await expect(lists).toHaveCount(1);
  await expect(list(gm.page, "s", ctx.heroUuid, villain)).toHaveCount(1);
  await waitFor(
    gm.page,
    `return game.actors.find((a) => a.uuid === arg.villain)?.flags["${M}"] === undefined;`,
    { villain },
  );
  expect(gm.errors).toEqual([]);
});

test("a player who loses the character loses its bastion and staff too", async () => {
  // Act: Player1 no longer owns the hero
  await evaluate(
    gm.page,
    `await game.actors.get(arg.heroId).update({ ownership: _replace({ default: 0 }) });`,
    ctx,
  );

  // Assert: the bastion and the linked Ann follow
  await waitFor(
    gm.page,
    `${STATE}
    const ann = game.actors.get(arg.annId);
    return bastion.ownership[arg.playerId] === undefined
      && ann.ownership[arg.playerId] === undefined;`,
  );
  expect(gm.errors).toEqual([]);
});
