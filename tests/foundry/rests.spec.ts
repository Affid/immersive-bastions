// Rests, end to end with a GM and a player in two browsers, with facility
// items made by hand (no DMG module needed): a long rest through dnd5e's
// own dialog gives the charm rooms' charms only with "Rested at the
// bastion" ticked, once, and they go when spent or after 7 days; a short
// rest gives the Workshop's inspiration and the Sacristy's slot once per
// long rest; Fortifying Rites put on another character give it temp HP
// at its long rest; the Observatory's charm goes to the character the
// player picks; the Theater's contributors get their dice; a charm item
// picked in the Charm items window is given instead of the built-in one.
// Everything is named "E2E Rests" and deleted.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const ONES = 0.999;
const DAY = 86_400;

interface Ctx {
  heroId: string;
  heroUuid: string;
  friendId: string;
  friendUuid: string;
  studyId: string;
  sanctumId: string;
  observatoryId: string;
  theaterId: string;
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
  if (globalThis.__e2eUniform) CONFIG.Dice.randomUniform = globalThis.__e2eUniform;
  for (const a of [...foundry.applications.instances.values()])
    if (a.id?.startsWith("${M}-")) await a.close();
  await game.settings.set("${M}", "charmItems", {});
  for (const i of game.items.filter((i) => i.name.startsWith("E2E Rests"))) await i.delete();
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E Rests")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.includes("E2E Rests") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
`;

/** The hero, the friend, the bastion, and the module's items on each. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const friend = game.actors.get(arg.friendId);
  const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const own = (actor) => actor.items.filter((i) => i.getFlag("${M}", "restItem"));
  const charms = (actor) => own(actor).map((i) => i.getFlag("${M}", "restItem").key ?? "die").sort().join();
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

/** A bastion turn passes for the hero on the GM's client. */
async function endTurn(dice: readonly number[] = []): Promise<void> {
  await fixDice(dice);
  await evaluate(
    gm.page,
    `await game.time.advance(7 * ${DAY});
    await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId));`,
    ctx,
  );
}

/** A rest on `page` without dnd5e's dialog; `box` stands for its box. */
async function rest(
  page: Page,
  who: "heroId" | "friendId",
  type: "short" | "long",
  box: boolean | null = null,
): Promise<void> {
  await evaluate(
    page,
    `const actor = game.actors.get(arg.id);
    await actor[arg.type === "long" ? "longRest" : "shortRest"]({
      dialog: false, chat: false, advanceTime: false, newDay: false,
      ...(arg.box === null ? {} : { "${M}": { atBastion: arg.box } }) });`,
    { id: ctx[who], type, box },
  );
}

/** Issues a room's Empower on the player's page, recorded by the GM's. */
async function empower(roomId: string): Promise<void> {
  await waitFor(
    player.page,
    `const room = game.actors.get(arg.heroId).items.get(arg.roomId);
    const order = room.system.activities.find((a) => a.type === "order" && a.order === "empower");
    return !!(await order?.use({ costs: { days: 7, gold: 0 } }, { configure: false }, {}));`,
    { ...ctx, roomId },
  );
  await waitFor(
    gm.page,
    `${STATE} return bastion.getFlag("${M}", "orderRecords")?.[arg.roomId]?.order === "empower";`,
    { ...ctx, roomId },
  );
}

/** Clicks the choice button on the hero's latest card with this flag. */
async function cardButton(flag: "giftId" | "theaterId"): Promise<void> {
  await waitFor(
    player.page,
    `const cards = game.messages.contents.filter((m) => m.getFlag("${M}", "actorUuid") === arg.heroUuid
      && m.getFlag("${M}", arg.flag));
    const last = cards.at(-1);
    const button = document.querySelector(\`#chat [data-message-id="\${last?.id}"] [data-ib-rest-choice]\`);
    button?.click();
    return !!button;`,
    { ...ctx, flag },
  );
}

const dialogNamed = (page: Page, text: string) =>
  page.locator("dialog.application").filter({ hasText: text }).last();

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const config = game.settings.get("dnd5e", "bastionConfiguration");
    const plain = config.toObject?.() ?? config;
    if (!plain.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...plain, enabled: true });
    const p1 = game.users.getName("Player1").id;
    const p2 = game.users.getName("Player2").id;
    const hero = await Actor.create({ name: "E2E Rests Hero", type: "character",
      ownership: { default: 0, [p1]: 3 } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Rests Wizard", type: "class",
      system: { identifier: "wizard", levels: 13, spellcasting: { progression: "full", ability: "int" } } }]);
    const friend = await Actor.create({ name: "E2E Rests Friend", type: "character",
      ownership: { default: 0, [p2]: 3 } });
    const room = (name, subtype, size, order = "") => ({ name, type: "facility", system: {
      type: { value: "special", subtype }, building: { built: true }, size, order,
      hirelings: { value: [], max: 1 } } });
    await hero.createEmbeddedDocuments("Item", [
      room("E2E Rests Study", "arcaneStudy", "roomy", "craft"),
      room("E2E Rests Workshop", "workshop", "roomy", "craft"),
      room("E2E Rests Sacristy", "sacristy", "roomy", "craft"),
      room("E2E Rests Sanctum", "sanctum", "roomy", "empower"),
      room("E2E Rests Observatory", "observatory", "roomy", "empower"),
      room("E2E Rests Theater", "theater", "vast", "empower"),
    ]);
    const named = (name) => hero.items.getName(name).id;
    return { heroId: hero.id, heroUuid: hero.uuid, friendId: friend.id, friendUuid: friend.uuid,
      studyId: named("E2E Rests Study"), sanctumId: named("E2E Rests Sanctum"),
      observatoryId: named("E2E Rests Observatory"), theaterId: named("E2E Rests Theater") };`,
  );
  await waitFor(gm.page, `${STATE} return !!bastion;`);
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

/** dnd5e's own long rest dialog on the player's page; untick to rest away. */
async function longRestDialog(untick: boolean): Promise<void> {
  await evaluate(
    player.page,
    `game.actors.get(arg.heroId).longRest({ chat: false, advanceTime: false, newDay: false });`,
    ctx,
  );
  const dialog = dialogNamed(player.page, "Rested at the bastion");
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  const box = dialog.locator(`input[name="${M}.atBastion"]`);
  await expect(box).toBeChecked();
  if (untick) await box.uncheck();
  await dialog.locator("button[type='submit']").click();
  await expect(dialog).toHaveCount(0);
}

test("a long rest through dnd5e's dialog gives the charms only at the bastion", async () => {
  // Arrange: the box unticked
  await longRestDialog(true);
  await player.page.waitForTimeout(2_000);
  const away = await evaluate<string>(
    gm.page,
    `${STATE} return charms(hero);`,
    ctx,
  );

  // Act: the same rest with the box left ticked
  await longRestDialog(false);

  // Assert: three charms, the Study's casting dnd5e's Identify for free
  expect(away).toBe("");
  await waitFor(
    gm.page,
    `${STATE} return charms(hero) === "arcaneStudy,observatory,sanctum";`,
  );
  const cast = await evaluate<{
    uuid: string;
    slot: boolean;
    material: boolean;
  }>(
    gm.page,
    `${STATE} const study = own(hero).find((i) => i.getFlag("${M}", "restItem").key === "arcaneStudy");
    const a = study.system.activities.contents[0];
    return { uuid: a.spell.uuid, slot: a.consumption.spellSlot, material: a.spell.properties.has("material") };`,
    ctx,
  );
  expect(cast).toEqual({
    uuid: "Compendium.dnd5e.spells24.Item.phbsplIdentify00",
    slot: false,
    material: true,
  });
  expect(player.errors).toEqual([]);
});

test("a charm is given once, and goes when spent or after 7 days", async () => {
  // Act: another rest; then the Study's charm is spent
  await rest(player.page, "heroId", "long");
  await player.page.waitForTimeout(1_500);
  const twice = await evaluate<string>(
    gm.page,
    `${STATE} return charms(hero);`,
    ctx,
  );
  await evaluate(
    player.page,
    `${STATE} const study = own(hero).find((i) => i.getFlag("${M}", "restItem").key === "arcaneStudy");
    await study.update({ "system.uses.spent": 1 });`,
    ctx,
  );

  // Assert: not twice; the spent one goes, the others after 8 days
  expect(twice).toBe("arcaneStudy,observatory,sanctum");
  await waitFor(
    gm.page,
    `${STATE} return charms(hero) === "observatory,sanctum";`,
  );
  await evaluate(gm.page, `await game.time.advance(8 * ${DAY});`);
  await waitFor(gm.page, `${STATE} return charms(hero) === "";`);
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("a short rest gives the Workshop's inspiration and the Sacristy's slot once per long rest", async () => {
  // Arrange: a spent 3rd-level slot, no inspiration
  await evaluate(
    gm.page,
    `${STATE} await hero.update({ "system.attributes.inspiration": false, "system.spells.spell3.value": 1, "system.spells.spell1.value": 1 });`,
    ctx,
  );

  // Act: dnd5e's own short rest dialog, the 1st level picked over the 3rd
  await evaluate(
    player.page,
    `game.actors.get(arg.heroId).shortRest({ chat: false, advanceTime: false, autoHD: false });`,
    ctx,
  );
  const dialog = dialogNamed(player.page, "Rested at the bastion");
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.locator(`select[name="${M}.slot"]`).selectOption("1");
  await dialog.locator("button[type='submit']").click();

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return hero.system.attributes.inspiration === true
      && hero.system.spells.spell1.value === 2 && hero.system.spells.spell3.value === 1;`,
  );

  // Act: inspiration spent; another short rest gives nothing
  await evaluate(
    gm.page,
    `${STATE} await hero.update({ "system.attributes.inspiration": false });`,
    ctx,
  );
  await rest(player.page, "heroId", "short", true);
  await player.page.waitForTimeout(1_500);
  const second = await evaluate<{ inspired: boolean; slot: number }>(
    gm.page,
    `${STATE} return { inspired: hero.system.attributes.inspiration, slot: hero.system.spells.spell1.value };`,
    ctx,
  );

  // Assert: nothing again; a long rest clears the marks
  expect(second).toEqual({ inspired: false, slot: 2 });
  await rest(player.page, "heroId", "long", true);
  await waitFor(
    gm.page,
    `${STATE} const marks = bastion.getFlag("${M}", "restMarks");
    return marks?.workshop === false && marks?.sacristy === false
      && charms(hero) === "arcaneStudy,observatory,sanctum";`,
  );
  await evaluate(gm.page, `await game.time.advance(8 * ${DAY});`);
  await waitFor(gm.page, `${STATE} return charms(hero) === "";`);
  expect(player.errors).toEqual([]);
});

test("Fortifying Rites for another character give it temp HP at its long rest", async () => {
  // Arrange: the player names the friend on the Sanctum's card
  await evaluate(
    player.page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, "rooms");`,
    ctx,
  );
  const window = player.page.locator(`#${M}-bastion-${ctx.heroId}`);
  await expect(window).toBeVisible({ timeout: 15_000 });
  await window
    .locator(`select[data-ib-mode-of="${ctx.sanctumId}"]`)
    .selectOption(ctx.friendUuid);
  await window.locator(`[data-ib-room-mode="${ctx.sanctumId}"]`).click();
  await waitFor(
    player.page,
    `return game.actors.get(arg.heroId).items.get(arg.sanctumId).getFlag("${M}", "beneficiary") === arg.friendUuid;`,
  );

  // Act: Empower, then the friend's long rest (on the GM's page)
  await empower(ctx.sanctumId);
  await waitFor(
    gm.page,
    `${STATE} return friend.effects.some((e) => e.getFlag("${M}", "rite")?.kind === "rites");`,
  );
  await rest(gm.page, "friendId", "long");

  // Assert: the hero's level in temp HP
  await waitFor(
    gm.page,
    `${STATE} return friend.system.attributes.hp.temp === 13;`,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("the Observatory's charm goes to the character the player picks", async () => {
  // Arrange: Empower, and the turn ends on an odd die
  await empower(ctx.observatoryId);
  await endTurn();

  // Act: the player picks Heroism for the friend from the card
  await cardButton("giftId");
  const dialog = dialogNamed(player.page, "a charm from the stars");
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.locator(`input[value="heroism"]`).check();
  await dialog.locator("select[name='target']").selectOption(ctx.friendUuid);
  await dialog.locator("button[data-action='ok']").click();

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return charms(friend) === "heroism"
      && Object.keys(bastion.getFlag("${M}", "gifts") ?? {}).length === 0;`,
  );
  expect(player.errors).toEqual([]);
});

test("the Theater's contributors get a die each, and a spent die goes", async () => {
  // Arrange: Empower is 14 days; two turns pass
  await empower(ctx.theaterId);
  await waitFor(
    gm.page,
    `${STATE} return bastion.getFlag("${M}", "orderRecords")?.[arg.theaterId]?.days === 14;`,
  );
  await endTurn();
  await endTurn();

  // Act: the player ticks the friend too, and two checks succeeded
  await cardButton("theaterId");
  const dialog = dialogNamed(player.page, "the performances");
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog
    .locator(".checkbox")
    .filter({ hasText: "E2E Rests Friend" })
    .locator("input")
    .check();
  await dialog.locator("input[name='successes']").fill("2");
  await dialog.locator("button[data-action='ok']").click();

  // Assert: a d8 for both (the hero is level 13)
  await waitFor(
    gm.page,
    `${STATE} const die = (a) => own(a).find((i) => i.getFlag("${M}", "restItem").kind === "theaterDie");
    return die(hero)?.getFlag("${M}", "restItem").faces === 8 && !!die(friend);`,
  );

  // Act: the hero's die is spent
  await evaluate(
    player.page,
    `${STATE} const die = own(hero).find((i) => i.getFlag("${M}", "restItem").kind === "theaterDie");
    await die.update({ "system.uses.spent": 1 });`,
    ctx,
  );

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return !own(hero).some((i) => i.getFlag("${M}", "restItem").kind === "theaterDie");`,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("a charm item picked in the Charm items window is given instead", async () => {
  // Arrange: a world item, picked for the Sanctum's charm
  const uuid = await evaluate<string>(
    gm.page,
    `const item = await Item.create({ name: "E2E Rests Shiny Charm", type: "feat",
      system: { type: { value: "supernaturalGift", subtype: "charm" } } });
    game.modules.get("${M}").api.bastion.charmItems();
    return item.uuid;`,
  );
  const window = gm.page.locator(`#${M}-charm-items`);
  await expect(window).toBeVisible({ timeout: 15_000 });
  await window.locator(`input[name="sanctum"]`).fill(uuid);
  await window.locator("button[type='submit']").click();
  await waitFor(
    gm.page,
    `return game.settings.get("${M}", "charmItems")?.items?.sanctum === arg;`,
    uuid,
  );

  // Act
  await rest(player.page, "heroId", "long", true);

  // Assert: the copy, marked as the Sanctum's charm, with one use
  await waitFor(
    gm.page,
    `${STATE} const shiny = own(hero).find((i) => i.name === "E2E Rests Shiny Charm");
    return shiny?.getFlag("${M}", "restItem").key === "sanctum" && Number(shiny.system.uses.max) === 1;`,
  );
  expect(gm.errors).toEqual([]);
});
