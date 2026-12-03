// The setting books' rooms, part 1 (docs/PLAN.md 8.13), end to end with a
// GM and a player in two browsers, the rooms made by hand with the books'
// identifiers (the books themselves are never needed): the Emerald
// Enclave Grove's recruit, picked in dnd5e's Compendium Browser and free,
// declined on an odd d2 and joining as a defender on an even one; the
// Order of the Gauntlet Tournament Field's Empower charged 2,000 GP over
// 14 days; the Artificer's Forge refusing a Rare item and an ordinary one
// and taking an Uncommon one in half dnd5e's days; the Cult of the Dragon
// Archive asking a research topic. "Confirm event effects" is off and the
// event table cleared while it runs, the dice fixed; everything is named
// "E2E BookRooms" and deleted afterwards; the settings are put back.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, searchBrowser, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const DAY = 86_400;
const UNICORN = "Compendium.dnd5e.actors24.Actor.mmUnicorn0000000";
const TREANT = "Compendium.dnd5e.actors24.Actor.mmTreant00000000";
/** A die face f of n comes from u with ceil((1 - u) * n) = f. */
const D2_ONE = 0.9;
const D2_TWO = 0.1;
/** Every die past the list rolls a 1. */
const ONES = 0.999;

interface Ctx {
  heroId: string;
  heroUuid: string;
  groveId: string;
  fieldId: string;
  forgeId: string;
  archiveId: string;
  sword: string;
  rope: string;
  wand: string;
  table: unknown;
  confirm: unknown;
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

async function waitFor(
  page: Page,
  script: string,
  arg: unknown = ctx,
): Promise<void> {
  await expect
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 30_000 })
    .toBe(true);
}

const RESTORE_DICE = `if (globalThis.__e2eUniform) CONFIG.Dice.randomUniform = globalThis.__e2eUniform;`;

/** Only the spec's own: its hero, the hero's actors and folder, its items. */
const CLEAN = `
  ${RESTORE_DICE}
  for (const a of [...foundry.applications.instances.values()])
    if (a.id?.startsWith("${M}-")) await a.close();
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E BookRooms")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E BookRooms") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
  for (const f of game.folders.filter((f) => heroes.has(f.getFlag("${M}", "folderOf")))) await f.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E BookRooms"))) await i.delete();
`;

/** The hero, its bastion actor, its records and its rooms. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const records = bastion?.getFlag("${M}", "orderRecords") ?? {};
  const room = (key) => hero.items.get(arg[key]);
  const cards = game.messages.contents.filter((m) => m.getFlag("${M}", "actorUuid") === hero.uuid);
  const last = cards.at(-1);
`;

/** Fixes every die on the GM's page; past the list, every die rolls a 1. */
const fixDice = (values: readonly number[]): Promise<void> =>
  evaluate(
    gm.page,
    `globalThis.__e2eUniform ??= CONFIG.Dice.randomUniform;
    const queue = [...arg];
    CONFIG.Dice.randomUniform = () => queue.shift() ?? ${String(ONES)};`,
    values,
  );

/** A bastion turn passes for the hero on the GM's client, with these dice. */
async function endTurn(dice: readonly number[]): Promise<void> {
  await fixDice(dice);
  await evaluate(
    gm.page,
    `await game.time.advance(7 * ${String(DAY)});
    await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId));`,
    ctx,
  );
}

/** Issues an order through dnd5e's own use, without its dialog. */
const ISSUE = `
  const f = game.actors.get(arg.heroId).items.get(arg[arg.room]);
  const a = f.system.activities.find((x) => x.type === "order" && x.order === arg.order);
  const r = await a.use({ costs: { days: 7, gold: 0 },
    ...(arg.item ? { craft: { item: arg[arg.item], quantity: 1 } } : {}) }, { configure: false }, {});
  return !!r;
`;

const issue = (
  room: keyof Ctx,
  order: string,
  item?: keyof Ctx,
): Promise<boolean> =>
  evaluate<boolean>(player.page, ISSUE, { ...ctx, room, order, item });

/** The player recruits for the Grove, picking the creature in dnd5e's browser. */
async function recruitAtGrove(name: string, uuid: string): Promise<void> {
  await evaluate(
    player.page,
    `const grove = game.actors.get(arg.heroId).items.get(arg.groveId);
    grove.system.activities.find((a) => a.type === "order" && a.order === "recruit").use();`,
    ctx,
  );
  const browser = player.page.locator(".compendium-browser").last();
  await expect(browser).toBeVisible({ timeout: 20_000 });
  await searchBrowser(browser, name);
  const creature = browser.locator(`li.item[data-uuid="${uuid}"]`);
  await expect(creature).toBeVisible({ timeout: 20_000 });
  await creature.locator("dnd5e-checkbox[name='selected']").click();
  await browser.locator("button[type='submit']").click();
  const confirm = player.page.locator("dialog.application").last();
  await expect(confirm).toContainText("invited for free", { timeout: 20_000 });
  await confirm.locator("button[data-action='yes']").click();
  await waitFor(
    gm.page,
    `${STATE} const p = room("groveId").system.progress;
    return p.order === "recruit" && records[arg.groveId]?.costGp === 0;`,
  );
}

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
    await game.settings.set("${M}", "eventTable", "");
    await game.settings.set("${M}", "confirmEvents", false);
    if (!bastions.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...bastions, enabled: true });
    const playerId = game.users.getName("Player1").id;
    const item = async (name, type, system) =>
      (await Item.create({ name, type, ownership: { default: 2 }, system })).uuid;
    const sword = await item("E2E BookRooms Sword", "weapon",
      { identifier: "e2e-book-sword", rarity: "rare", properties: ["mgc"], price: { value: 5000, denomination: "gp" } });
    const rope = await item("E2E BookRooms Rope", "consumable",
      { identifier: "rope", type: { value: "trinket" }, price: { value: 1, denomination: "gp" } });
    const wand = await item("E2E BookRooms Wand", "consumable",
      { identifier: "e2e-book-wand", type: { value: "wand" }, rarity: "uncommon", properties: ["mgc"],
        price: { value: 400, denomination: "gp" } });
    const hero = await Actor.create({ name: "E2E BookRooms Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 3000 } } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E BookRooms Artificer", type: "class", system: { levels: 13 } }]);
    const room = (name, identifier, subtype, order, size, hirelings) => ({ name, type: "facility", system: {
      identifier, type: { value: "special", subtype }, building: { built: true }, size, order,
      hirelings: { value: [], max: hirelings } } });
    await hero.createEmbeddedDocuments("Item", [
      room("E2E BookRooms Grove", "emerald-enclave-grove", "menagerie", "recruit", "vast", 2),
      room("E2E BookRooms Field", "order-of-the-gauntlet-tournament-field", "", "empower", "vast", 1),
      room("E2E BookRooms Forge", "artificers-forge", "workshop", "craft", "roomy", 2),
      room("E2E BookRooms Archive", "cult-of-the-dragon-archive", "arcaneStudy", "research", "roomy", 1),
    ]);
    const id = (name) => hero.items.getName(name).id;
    return { heroId: hero.id, heroUuid: hero.uuid,
      groveId: id("E2E BookRooms Grove"), fieldId: id("E2E BookRooms Field"),
      forgeId: id("E2E BookRooms Forge"), archiveId: id("E2E BookRooms Archive"),
      sword, rope, wand, table, confirm, bastions };`,
  );
  // The bastion actor, staffing, and the Grove's sixteen defender slots.
  await waitFor(
    gm.page,
    `${STATE} return !!bastion && room("forgeId").system.hirelings.value.length === 2
      && room("groveId").system.defenders.max === 16;`,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `${CLEAN}
    await game.settings.set("${M}", "eventTable", arg.table);
    await game.settings.set("${M}", "confirmEvents", arg.confirm);
    await game.settings.set("dnd5e", "bastionConfiguration", arg.bastions);`,
    ctx,
  );
  // Unset when the setup failed before the player joined.
  await (player as Visitor | undefined)?.close();
  await gm.close();
});

test("the Grove's creature comes free, and declines on an odd d2", async () => {
  // Arrange: the player invites a Unicorn, a Celestial
  await recruitAtGrove("Unicorn", UNICORN);

  // Act
  await endTurn([D2_ONE]);

  // Assert: no creature, nothing paid, the card says it declined
  await waitFor(
    gm.page,
    `${STATE} return room("groveId").system.progress.order === ""
      && last?.content.includes("declined the invitation");`,
  );
  const state = await evaluate<{ defenders: number; gp: number }>(
    gm.page,
    `${STATE} return { defenders: room("groveId").system.defenders.value.length,
      gp: hero.system.currency.gp };`,
    ctx,
  );
  expect(state).toEqual({ defenders: 0, gp: 3000 });
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("the Grove's creature moves in on an even d2, as a defender of the owner's", async () => {
  // Arrange: a Treant, Huge, fills the empty Grove
  await recruitAtGrove("Treant", TREANT);

  // Act
  await endTurn([D2_TWO]);

  // Assert
  await waitFor(
    gm.page,
    `${STATE} const [uuid] = room("groveId").system.defenders.value;
    const treant = uuid ? fromUuidSync(uuid) : null;
    return treant?.name === "Treant" && treant.getFlag("${M}", "role") === "creature"
      && treant.testUserPermission(game.users.getName("Player1"), "OWNER")
      && last?.content.includes("accepted the invitation");`,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("the Tournament Field's Empower costs its 2,000 GP of prizes over 14 days", async () => {
  // Act: issued at dnd5e's 7 days and no gold
  expect(await issue("fieldId", "empower")).toBe(true);

  // Assert: the GM's client records the book's numbers and takes the prizes
  await waitFor(
    gm.page,
    `${STATE} const record = records[arg.fieldId];
    return record?.costGp === 2000 && record.days === 14
      && room("fieldId").system.progress.max === 14 && hero.system.currency.gp === 1000;`,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("the Artificer's Forge refuses Rare and ordinary items and crafts an Uncommon one in half the days", async () => {
  // Act
  const rare = await issue("forgeId", "craft", "sword");
  const ordinary = await issue("forgeId", "craft", "rope");
  const uncommon = await issue("forgeId", "craft", "wand");

  // Assert
  expect(rare).toBe(false);
  expect(ordinary).toBe(false);
  expect(uncommon).toBe(true);
  const full = await evaluate<number>(
    gm.page,
    `const wand = await fromUuid(arg.wand);
    return (await wand.system.getCraftCost({ baseItem: "craft" })).days;`,
    ctx,
  );
  expect(full).toBeGreaterThan(1);
  await waitFor(
    gm.page,
    `${STATE} return records[arg.forgeId]?.days === arg.half
      && room("forgeId").system.progress.max === arg.half;`,
    { ...ctx, half: Math.ceil(full / 2) },
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("the Cult of the Dragon Archive asks a research topic", async () => {
  // Act: the player uses the order as from the sheet
  await evaluate(
    player.page,
    `const archive = game.actors.get(arg.heroId).items.get(arg.archiveId);
    archive.system.activities.find((a) => a.type === "order" && a.order === "research").use();`,
    ctx,
  );
  const dialog = player.page
    .locator("dialog.application")
    .filter({ hasText: "Research at E2E BookRooms Archive" })
    .last();
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.locator("input[name='topic']").fill("Tiamat");
  await dialog.locator("button[data-action='ok']").click();

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return records[arg.archiveId]?.note?.topic === "Tiamat";`,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});
