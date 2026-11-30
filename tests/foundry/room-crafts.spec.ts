// Room crafts (M6 part 4), end to end with a GM and a player in two
// browsers, with facility and world items made by hand: a Smithy refuses
// Rope and takes Caltrops; a Workshop crafts with a tool picked on the
// Rooms tab; a Garden's type is picked there and its harvest set to the
// rules' number; a Garden's Change order asks the new type and sets it at
// once; a Laboratory's poison costs half its price in exactly 7 days; an
// item no tool list knows waits for the GM, whose Accept remembers it.
// Everything is named "E2E Crafts" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";

interface Ctx {
  heroId: string;
  heroUuid: string;
  smithyId: string;
  forgeId: string;
  workshopId: string;
  labId: string;
  gardenId: string;
  groveId: string;
  rope: string;
  caltrops: string;
  widget: string;
  torpor: string;
  rations: string;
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

const CLEAN = `
  for (const a of [...foundry.applications.instances.values()])
    if (a.id?.startsWith("${M}-")) await a.close();
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E Crafts")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.includes("E2E Crafts") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Crafts"))) await i.delete();
  await game.settings.set("${M}", "craftAllowed", {});
`;

/** The hero, its bastion actor, its records and holds. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const records = bastion?.getFlag("${M}", "orderRecords") ?? {};
  const holds = bastion?.getFlag("${M}", "orderHolds") ?? {};
  const room = (key) => hero.items.get(arg[key]);
`;

/** Issues an order through dnd5e's own use, without its dialog. */
const ISSUE = `
  const f = game.actors.get(arg.heroId).items.get(arg[arg.room]);
  const a = f.system.activities.find((x) => x.type === "order" && x.order === arg.order);
  const r = await a.use({ costs: { days: arg.days, gold: 0 },
    craft: { item: arg[arg.item], quantity: 1 } }, { configure: false }, {});
  return !!r;
`;

const issue = (
  room: keyof Ctx,
  item: keyof Ctx,
  order = "craft",
  days = 7,
): Promise<boolean> =>
  evaluate<boolean>(player.page, ISSUE, { ...ctx, room, item, order, days });

async function openRooms() {
  await evaluate(
    player.page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, "rooms");`,
    ctx,
  );
  const window = player.page.locator(`#${M}-bastion-${ctx.heroId}`);
  await expect(window).toBeVisible({ timeout: 15_000 });
  return window;
}

const dialogNamed = (page: Page, text: string) =>
  page.locator("dialog.application").filter({ hasText: text }).last();

/** Picks a room's mode on the Rooms tab and confirms it. */
async function pickMode(roomId: string, value: string): Promise<void> {
  const rooms = await openRooms();
  await rooms
    .locator(`select[data-ib-mode-of="${roomId}"][data-ib-mode-slot="0"]`)
    .selectOption(value);
  await rooms.locator(`[data-ib-room-mode="${roomId}"]`).click();
  await player.page
    .locator("dialog.application button[data-action='yes']")
    .last()
    .click();
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const config = game.settings.get("dnd5e", "bastionConfiguration");
    const plain = config.toObject?.() ?? config;
    if (!plain.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...plain, enabled: true });
    const playerId = game.users.getName("Player1").id;
    const item = async (name, type, identifier, gp, system = {}) =>
      (await Item.create({ name, type, ownership: { default: 2 },
        system: { identifier, price: { value: gp, denomination: "gp" }, ...system } })).uuid;
    const rope = await item("E2E Crafts Rope", "consumable", "rope", 1, { type: { value: "trinket" } });
    const caltrops = await item("E2E Crafts Caltrops", "consumable", "caltrops", 1, { type: { value: "trinket" } });
    const widget = await item("E2E Crafts Widget", "loot", "e2e-widget", 10, { type: { value: "gear" } });
    const torpor = await item("E2E Crafts Torpor", "consumable", "torpor", 600, { type: { value: "poison", subtype: "ingested" } });
    const rations = await item("E2E Crafts Rations", "consumable", "rations", 1, { type: { value: "food" } });
    const hero = await Actor.create({ name: "E2E Crafts Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 1000 } } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Crafts Wizard", type: "class", system: { levels: 9 } }]);
    const room = (name, subtype, order) => ({ name, type: "facility", system: {
      type: { value: "special", subtype }, building: { built: true }, size: "roomy", order,
      hirelings: { value: [], max: 1 } } });
    await hero.createEmbeddedDocuments("Item", [
      room("E2E Crafts Smithy", "smithy", "craft"),
      room("E2E Crafts Forge", "smithy", "craft"),
      room("E2E Crafts Workshop", "workshop", "craft"),
      room("E2E Crafts Laboratory", "laboratory", "craft"),
      room("E2E Crafts Garden", "garden", "harvest"),
      room("E2E Crafts Grove", "garden", "harvest"),
    ]);
    const id = (name) => hero.items.getName(name).id;
    return { heroId: hero.id, heroUuid: hero.uuid,
      smithyId: id("E2E Crafts Smithy"), forgeId: id("E2E Crafts Forge"),
      workshopId: id("E2E Crafts Workshop"), labId: id("E2E Crafts Laboratory"),
      gardenId: id("E2E Crafts Garden"), groveId: id("E2E Crafts Grove"),
      rope, caltrops, widget, torpor, rations };`,
  );
  // The bastion actor and auto-staffing.
  await waitFor(
    gm.page,
    `${STATE} return !!bastion && room("smithyId").system.hirelings.value.length === 1;`,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("a Smithy refuses Rope and takes Caltrops", async () => {
  // Act: Rope, which Weaver's Tools make, then Caltrops
  const rope = await issue("smithyId", "rope");
  const caltrops = await issue("smithyId", "caltrops");

  // Assert: only the Caltrops run, recorded by the GM's client
  expect(rope).toBe(false);
  expect(caltrops).toBe(true);
  await waitFor(
    gm.page,
    `${STATE} return records[arg.smithyId]?.craftItem === arg.caltrops;`,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("a Workshop crafts with the tool picked on the Rooms tab", async () => {
  // Arrange: no tools yet, so Rope is refused
  expect(await issue("workshopId", "rope")).toBe(false);

  // Act: the player picks Weaver's Tools on the Rooms tab
  await pickMode(ctx.workshopId, "weaver");
  await waitFor(
    player.page,
    `${STATE} return room("workshopId").getFlag("${M}", "workshopTools")?.[0] === "weaver";`,
  );

  // Assert: Rope now runs
  expect(await issue("workshopId", "rope")).toBe(true);
  await waitFor(
    gm.page,
    `${STATE} return records[arg.workshopId]?.craftItem === arg.rope;`,
  );
  expect(player.errors).toEqual([]);
});

test("a food Garden's harvest is set to the rules' 100 Rations", async () => {
  // Arrange: the player picks the Garden's type
  await pickMode(ctx.gardenId, "food");
  await waitFor(
    player.page,
    `${STATE} return room("gardenId").getFlag("${M}", "gardenTypes")?.[0] === "food";`,
  );

  // Act: one Rations typed
  expect(await issue("gardenId", "rations", "harvest")).toBe(true);

  // Assert: the GM's client sets the rules' number
  await waitFor(
    gm.page,
    `${STATE} return room("gardenId").system.craft.quantity === 100
      && records[arg.gardenId]?.quantity === 100;`,
  );
  expect(gm.errors).toEqual([]);
});

test("a Garden's Change asks the new type and sets it at once", async () => {
  // Act: the player uses the Change order as from the sheet
  await evaluate(
    player.page,
    `const grove = game.actors.get(arg.heroId).items.get(arg.groveId);
    grove.system.activities.find((a) => a.type === "order" && a.order === "change").use();`,
    ctx,
  );
  const dialog = dialogNamed(player.page, "Change E2E Crafts Grove");
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.locator("input[name='type'][value='herb']").check();
  await dialog.locator("button[data-action='ok']").click();

  // Assert: the type at once, the room busy for 21 days
  await waitFor(
    gm.page,
    `${STATE} const grove = room("groveId");
    return grove.getFlag("${M}", "gardenTypes")?.[0] === "herb"
      && grove.system.progress.order === "change" && grove.system.progress.max === 21;`,
  );
  expect(player.errors).toEqual([]);
});

test("a Laboratory's poison costs half its price, in exactly 7 days", async () => {
  // Act: Torpor, typed at dnd5e's 60 days
  expect(await issue("labId", "torpor", "craft", 60)).toBe(true);

  // Assert: 300 gp and 7 days by the room's own recipe
  await waitFor(
    gm.page,
    `${STATE} const r = records[arg.labId];
    return r?.costGp === 300 && r?.days === 7 && room("labId").system.progress.max === 7;`,
  );
  expect(gm.errors).toEqual([]);
});

test("an item no list knows waits for the GM, whose Accept remembers it", async () => {
  // Act: the player orders the widget; the GM's client holds it
  expect(await issue("forgeId", "widget")).toBe(true);
  await waitFor(
    gm.page,
    `${STATE} return holds[arg.forgeId]?.reason === "unlisted" && !records[arg.forgeId];`,
  );

  // The GM accepts from the hold card
  await waitFor(
    gm.page,
    `const card = game.messages.contents.filter((m) =>
      m.getFlag("${M}", "card") === "hold" && m.getFlag("${M}", "facilityId") === arg.forgeId).at(-1);
    const button = document.querySelector(
      \`#chat [data-message-id="\${card?.id}"] [data-ib-action="accept"]\`);
    button?.click();
    return !!button;`,
  );

  // Assert: recorded, and remembered for Smithies
  await waitFor(
    gm.page,
    `${STATE} const allowed = game.settings.get("${M}", "craftAllowed");
    return !!records[arg.forgeId] && !holds[arg.forgeId]
      && allowed["id:e2e-widget"]?.includes("smithy") === true;`,
  );
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});
