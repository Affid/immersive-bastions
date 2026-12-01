// The rest of the staff rules, end to end with a GM and a player in two
// browsers: the GM's slot table gives a Pub the player enlarges its
// hireling slots; a Teleportation Circle's caster visits for 14 days and
// casts a Wizard spell the player picks, components paid; a Guildhall
// works only for a guild and the Bakers pay into the purse; a Menagerie
// creature its owner keeps out of attacks survives one. Each facility has
// a hero of its own; everything is named "E2E Rest" and deleted
// afterwards, and the slot table goes back to the rules.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { joinWorld, searchBrowser, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const SPELLS = "Compendium.dnd5e.spells24.Item";
/** Level 1, "a pearl worth 100+ GP": the cost is read from the text. */
const IDENTIFY = `${SPELLS}.phbsplIdentify00`;
/** Level 3 and level 5 Wizard spells that a search for "Circle" finds. */
const MAGIC_CIRCLE = `${SPELLS}.phbsplMagicCircl`;
const TELEPORTATION_CIRCLE = `${SPELLS}.phbsplTeleportat`;
const SLOT_TABLE = `#${M}-slot-table`;
/**
 * Every die on the GM's page rolls its highest face, or a 1: Foundry
 * maps a uniform draw u to the face ceil((1 - u) * faces).
 */
const HIGHEST = 0.001;
const ONES = 0.999;

/** A hero owned by Player1 with one facility from the DMG module. */
interface Hero {
  heroId: string;
  heroUuid: string;
  roomId: string;
}

interface HeroSpec {
  readonly name: string;
  readonly level: number;
  readonly gp: number;
  /** The facility's id in the DMG module's `bastions` pack. */
  readonly dmgId: string;
  readonly room: string;
}

let gm: Visitor;
let player: Visitor;
// Each facility's tests share its hero, in order.
let circle: Hero;
let hall: Hero;
let pets: Hero;
let creature: string;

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
  arg: unknown = null,
): Promise<void> {
  await expect
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 20_000 })
    .toBe(true);
}

const RESTORE_DICE = `if (globalThis.__e2eUniform) CONFIG.Dice.randomUniform = globalThis.__e2eUniform;`;

const CLEAN = `
  ${RESTORE_DICE}
  await game.settings.set("${M}", "slotTable", {});
  for (const a of [...foundry.applications.instances.values()])
    if (a.id === "${M}-slot-table" || a.id === "settings-config") await a.close();
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E Rest")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.includes("E2E Rest") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
`;

/** The hero, its room, its bastion actor and the bastion's ledger. */
const ROOM = `
  const hero = game.actors.get(arg.heroId);
  const room = hero.items.get(arg.roomId);
  const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const ledger = Object.values(bastion?.getFlag("${M}", "ledger") ?? {});
  const purse = bastion?.system.currency.gp ?? 0;
`;

/** Issues the room's order through dnd5e's own use, without its dialog. */
const ISSUE = `
  const room = game.actors.get(arg.heroId).items.get(arg.roomId);
  const order = room.system.activities.find((a) => a.type === "order" && a.order === arg.order);
  return !!(await order.use({ costs: arg.costs }, { configure: false }, {}));
`;

const issue = (
  hero: Hero,
  order: string,
  costs: { days: number; gold: number },
): Promise<boolean> =>
  evaluate<boolean>(player.page, ISSUE, { ...hero, order, costs });

/** Creates the hero; its bastion actor and the room's staff follow. */
async function makeHero(spec: HeroSpec): Promise<Hero> {
  const hero = await evaluate<Hero>(
    gm.page,
    `const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({ name: arg.name, type: "character",
      ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: arg.gp } } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Rest Fighter", type: "class", system: { levels: arg.level } }]);
    const item = (await fromUuid("Compendium.dnd-dungeon-masters-guide.bastions.Item." + arg.dmgId)).toObject();
    const [room] = await hero.createEmbeddedDocuments("Item", [
      { ...item, name: arg.room, system: { ...item.system, building: { built: true } } }]);
    return { heroId: hero.id, heroUuid: hero.uuid, roomId: room.id };`,
    spec,
  );
  // Auto-staffing fills the room's hireling slots.
  await waitFor(
    gm.page,
    `${ROOM} return !!bastion && room.system.hirelings.value.length === room.system.hirelings.max;`,
    hero,
  );
  return hero;
}

/** Waits until the GM's client has recorded the room's running order. */
const recorded = (hero: Hero): Promise<void> =>
  waitFor(
    gm.page,
    `${ROOM} return !!bastion?.getFlag("${M}", "orderRecords")?.[arg.roomId];`,
    hero,
  );

/** Fixes every die on the GM's page; the GM's client rolls the bastions'. */
const fixDice = (value: number | readonly number[]): Promise<void> =>
  evaluate(
    gm.page,
    `globalThis.__e2eUniform ??= CONFIG.Dice.randomUniform;
    const queue = Array.isArray(arg) ? [...arg] : [];
    CONFIG.Dice.randomUniform = () => queue.shift() ?? (Array.isArray(arg) ? ${ONES} : arg);`,
    value,
  );

const restoreDice = (): Promise<void> => evaluate(gm.page, RESTORE_DICE);

/** Runs `work` with the GM's dice fixed, and puts them back after. */
async function withDice(
  value: number | readonly number[],
  work: () => Promise<void>,
): Promise<void> {
  await fixDice(value);
  try {
    await work();
  } finally {
    await restoreDice();
  }
}

/** A week passes for the hero, on the GM's client. */
const advanceWeek = (hero: Hero, later = false): Promise<void> =>
  evaluate(
    gm.page,
    `// An advance at the same moment as the last is a repeat.
    if (arg.later) await game.time.advance(3600);
    await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId), { duration: 7 });`,
    { ...hero, later },
  );

/** The hero's Bastion window on the player's page, opened on a tab. */
async function openTab(hero: Hero, tab: string): Promise<Locator> {
  const opened = await evaluate<boolean>(
    player.page,
    `return game.modules.get("${M}").api.bastion.open(arg.heroUuid, arg.tab);`,
    { ...hero, tab },
  );
  expect(opened).toBe(true);
  const panel = player.page.locator(
    `#${M}-bastion-${hero.heroId} [data-ib-panel="${tab}"]`,
  );
  await expect(panel).toBeVisible({ timeout: 20_000 });
  return panel;
}

/** Closes the player's Bastion windows, so none covers the next test's. */
const closeWindows = (): Promise<void> =>
  evaluate(
    player.page,
    `for (const app of [...foundry.applications.instances.values()])
       if (app.id?.startsWith("${M}-bastion-")) await app.close();`,
  );

/** A creature of the module's for the hero's Menagerie, owned like the hero. */
const ADD_CREATURE = `
  const hero = game.actors.get(arg.heroId);
  const playerId = game.users.getName("Player1").id;
  const wolf = await Actor.create({ name: "E2E Rest Wolf", type: "npc",
    ownership: { default: 0, [playerId]: 3 },
    flags: { "${M}": { ownerUuid: hero.uuid, role: "creature" } } });
  await hero.items.get(arg.roomId).update({ "system.defenders.value": [wolf.uuid] });
  return wolf.uuid;
`;

/** The last card of a kind about the hero, as the page sees it, and its text. */
const LAST_CARD = `
  const card = game.messages.contents.findLast((m) =>
    m.getFlag("${M}", "card") === arg.card && m.getFlag("${M}", "actorUuid") === arg.heroUuid);
  const shown = document.createElement("div");
  shown.innerHTML = card?.content ?? "";
  const text = shown.textContent;
`;

test.describe.configure({ mode: "serial" });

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
  await evaluate(gm.page, CLEAN);
  await confirmOff(gm.page);
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await confirmBack(gm.page);
  await player.close();
  await gm.close();
});

test("slot table: the GM's table gives the Pub the player enlarges five hirelings", async () => {
  // Arrange: a Roomy Pub with its one hireling
  const pub = await makeHero({
    name: "E2E Rest Pub Hero",
    level: 9,
    gp: 2500,
    dmgId: "dmgPub0000000000",
    room: "E2E Rest Pub",
  });

  // Act: the GM opens the table from the api, types 5 and saves
  expect(
    await evaluate<boolean>(
      gm.page,
      `return game.modules.get("${M}").api.bastion.slotTable();`,
    ),
  ).toBe(true);
  const table = gm.page.locator(SLOT_TABLE);
  const vastPub = table.getByLabel("Pub, Vast, hirelings", { exact: true });
  await expect(vastPub).toHaveValue("4", { timeout: 20_000 });
  await vastPub.fill("5");
  await table.locator("button[type='submit']").click();

  // Assert: saved, and the window closed
  await expect(table).toHaveCount(0);
  await waitFor(
    gm.page,
    `return game.settings.get("${M}", "slotTable")?.table?.pub?.vast?.hirelings === 5;`,
  );

  // Act: the player enlarges the Pub through dnd5e's own order
  expect(await issue(pub, "enlarge", { days: 0, gold: 2000 })).toBe(true);

  // Assert: Vast, charged 2,000 gp by the GM's client, five hirelings
  await waitFor(
    gm.page,
    `${ROOM}
    return room.system.size === "vast" && hero.system.currency.gp === 500
      && ledger.some((e) => e.amountGp === 2000 && e.status === "paid");`,
    pub,
  );
  await waitFor(
    gm.page,
    `${ROOM} return room.system.hirelings.max === 5 && room.system.hirelings.value.length === 5;`,
    pub,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("slot table: the settings' Slot table button opens the table, and Reset to the rules asks, then stores {}", async () => {
  // Arrange: the module's settings
  await evaluate(gm.page, `await game.settings.sheet.render({ force: true });`);
  const settings = gm.page.locator("#settings-config");
  await settings
    .locator(`button[data-group="categories"][data-tab="${M}"]`)
    .click();

  // Act: the button, then Reset to the rules, answered yes
  await settings.locator(`button[data-key="${M}.slotTableMenu"]`).click();
  const table = gm.page.locator(SLOT_TABLE);
  const vastPub = table.getByLabel("Pub, Vast, hirelings", { exact: true });
  await expect(vastPub).toHaveValue("5", { timeout: 20_000 });
  await evaluate(gm.page, `await game.settings.sheet.close();`);
  await table.locator("[data-ib-slot='reset']").click();
  const confirm = gm.page.locator("dialog.application").last();
  await expect(confirm).toContainText("goes back to the rules' numbers");
  await confirm.locator("button[data-action='yes']").click();

  // Assert: the rules' table again, stored as {}
  await waitFor(
    gm.page,
    `return JSON.stringify(game.settings.get("${M}", "slotTable")) === "{}";`,
  );
  await expect(vastPub).toHaveValue("4");
  await table.locator("[data-ib-slot='cancel']").click();
  await expect(table).toHaveCount(0);
  expect(gm.errors).toEqual([]);
});

test("Teleportation Circle: an even roll at the recruit's end brings a caster for 14 days, told to the player", async () => {
  // Arrange: a level 9 owner, so spells of level 4 or lower
  circle = await makeHero({
    name: "E2E Rest Circle Hero",
    level: 9,
    gp: 500,
    dmgId: "dmgTeleportation",
    room: "E2E Rest Circle",
  });
  expect(await issue(circle, "recruit", { days: 7, gold: 0 })).toBe(true);
  await recorded(circle);

  // Act: a week passes; the circle's 1d2 rolls a 2
  await withDice(HIGHEST, async () => {
    await advanceWeek(circle);
    await waitFor(
      gm.page,
      `${ROOM} return bastion.getFlag("${M}", "visits")?.[arg.roomId]?.daysLeft === 14;`,
      circle,
    );
  });

  // Assert: a card whispered to the player; the room's card shows the visit
  await waitFor(
    player.page,
    `${LAST_CARD}
    return !!card && card.whisper.includes(game.user.id)
      && text.includes("A friendly spellcaster came through the circle");`,
    { ...circle, card: "circle" },
  );
  const rooms = await openTab(circle, "facilities");
  await expect(rooms).toContainText(
    "E2E Rest Circle: a caster visits, 14 day(s) left",
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("Teleportation Circle: the visit counts down a week at a time", async () => {
  // Act: another week; the turn's event is "All is well"
  await withDice(ONES, async () => {
    await advanceWeek(circle, true);
    await waitFor(
      gm.page,
      `${LAST_CARD} return card?.getFlag("${M}", "event") === "all-is-well";`,
      { ...circle, card: "event" },
    );
  });

  // Assert
  const rooms = await openTab(circle, "facilities");
  await expect(rooms).toContainText(
    "E2E Rest Circle: a caster visits, 7 day(s) left",
  );
  expect(gm.errors).toEqual([]);
});

test("Teleportation Circle: the player asks for a Wizard spell up to level 4 in dnd5e's browser and pays its components; the caster leaves", async () => {
  // Arrange
  const before = await evaluate<number>(
    gm.page,
    `${ROOM} return purse + hero.system.currency.gp;`,
    circle,
  );
  const rooms = await openTab(circle, "facilities");

  // Act: "Ask for a spell" opens the browser, locked to level 4 and below
  await rooms.locator(`[data-ib-room-spell="${circle.roomId}"]`).click();
  const browser = player.page.locator(".compendium-browser").last();
  await expect(browser).toBeVisible({ timeout: 20_000 });
  await searchBrowser(browser, "Circle");
  await expect(
    browser.locator(`li.item[data-uuid="${MAGIC_CIRCLE}"]`),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    browser.locator(`li.item[data-uuid="${TELEPORTATION_CIRCLE}"]`),
  ).toHaveCount(0);
  await searchBrowser(browser, "Identify");
  const identify = browser.locator(`li.item[data-uuid="${IDENTIFY}"]`);
  await identify.locator("dnd5e-checkbox[name='selected']").click();
  await browser.locator("button[type='submit']").click();
  const confirm = player.page.locator("dialog.application").last();
  await expect(confirm).toContainText("100 gp", { timeout: 20_000 });
  await confirm.locator("button[data-action='yes']").click();

  // Assert: paid through the ledger, the visit over, a card with the spell
  await waitFor(
    gm.page,
    `${ROOM}
    return purse + hero.system.currency.gp === arg.before - 100
      && ledger.some((e) => e.source === "service" && e.amountGp === 100 && e.status === "paid")
      && !bastion.getFlag("${M}", "visits")?.[arg.roomId];`,
    { ...circle, before },
  );
  await waitFor(
    player.page,
    `${LAST_CARD} return !!card && text.includes("Identify") && text.includes("100 gp, paid");`,
    { ...circle, card: "circle" },
  );
  await expect(rooms).not.toContainText("a caster visits");
  await closeWindows();
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("Guildhall: a recruit order with no guild is refused, with a pointer to the Facilities tab", async () => {
  // Arrange
  hall = await makeHero({
    name: "E2E Rest Guild Hero",
    level: 17,
    gp: 0,
    dmgId: "dmgGuildhall0000",
    room: "E2E Rest Guildhall",
  });

  // Act
  const issued = await issue(hall, "recruit", { days: 7, gold: 0 });

  // Assert: refused, and no order runs
  expect(issued).toBe(false);
  await expect(
    player.page.locator("#notifications .notification", {
      hasText:
        "Choose the Guildhall's guild on the Bastion window's Facilities tab first.",
    }),
  ).toBeVisible();
  expect(
    await evaluate<string>(
      gm.page,
      `${ROOM} return room.system.progress.order ?? "";`,
      hall,
    ),
  ).not.toBe("recruit");
  expect(player.errors).toEqual([]);
});

test("Guildhall: the player chooses the Bakers' guild once, on the room's card", async () => {
  // Arrange
  const rooms = await openTab(hall, "facilities");

  // Act
  await rooms
    .locator(`select[data-ib-guild-of="${hall.roomId}"]`)
    .selectOption("bakers");
  await rooms.locator(`[data-ib-room-guild="${hall.roomId}"]`).click();
  const confirm = player.page.locator("dialog.application").last();
  await expect(confirm).toContainText("Make the Bakers' guild the guild");
  await confirm.locator("button[data-action='yes']").click();

  // Assert: chosen; the owner can't change it now
  await waitFor(
    gm.page,
    `${ROOM} return room.getFlag("${M}", "guild") === "bakers";`,
    hall,
  );
  await expect(rooms).toContainText("Guild: Bakers' guild");
  await expect(
    rooms.locator(`select[data-ib-guild-of="${hall.roomId}"]`),
  ).toHaveCount(0);
  await closeWindows();
  expect(player.errors).toEqual([]);
});

test("Guildhall: the recruit order runs now, and the Bakers pay 500 gp into the purse after a week", async () => {
  // Act: the order
  expect(await issue(hall, "recruit", { days: 7, gold: 0 })).toBe(true);

  // Assert: it runs for a week
  await waitFor(
    gm.page,
    `${ROOM} return room.system.progress.order === "recruit" && room.system.progress.max === 7;`,
    hall,
  );
  await recorded(hall);

  // Act: the week passes
  const purseBefore = await evaluate<number>(
    gm.page,
    `${ROOM} return purse;`,
    hall,
  );
  await advanceWeek(hall);

  // Assert: 500 gp more in the purse, and a card that says so
  await waitFor(gm.page, `${ROOM} return purse === arg.purseBefore + 500;`, {
    ...hall,
    purseBefore,
  });
  await waitFor(
    player.page,
    `${LAST_CARD} return !!card && text.includes("paid 500 gp into the bastion's purse");`,
    { ...hall, card: "guild" },
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("Menagerie: the player switches a creature off with the Staff tab's shield", async () => {
  // Arrange: a Menagerie with one creature of the owner's
  pets = await makeHero({
    name: "E2E Rest Pet Hero",
    level: 13,
    gp: 0,
    dmgId: "dmgMenagerie0000",
    room: "E2E Rest Menagerie",
  });
  await waitFor(
    gm.page,
    `${ROOM} return room.system.defenders.max === 16;`,
    pets,
  );
  creature = await evaluate<string>(gm.page, ADD_CREATURE, pets);
  const staff = await openTab(pets, "staff");
  const shield = staff.locator(`[data-ib-defend="${pets.roomId}:defenders:0"]`);
  await expect(shield).toHaveAttribute("aria-pressed", "true", {
    timeout: 20_000,
  });

  // Act
  await shield.click();

  // Assert
  await expect(shield).toHaveAttribute("aria-pressed", "false");
  await waitFor(
    gm.page,
    `return fromUuidSync(arg.creature)?.getFlag("${M}", "defends") === false;`,
    { creature },
  );
  await closeWindows();
  expect(player.errors).toEqual([]);
});

test("Menagerie: an attack counts no defenders: the creature lives on in its slot, and a room shuts", async () => {
  // Act: an Attack (a d100 of 53), every attack die a 1
  let event: unknown;
  await withDice([0.475], async () => {
    event = await evaluate<unknown>(
      gm.page,
      `return game.modules.get("${M}").api.bastion.rollEvent(arg.heroUuid);`,
      pets,
    );
  });

  // Assert: nobody counted, so nobody lost; the room shut; the wolf alive
  expect(event).toBe("attack");
  await waitFor(
    gm.page,
    `${ROOM}
    ${LAST_CARD}
    const wolf = fromUuidSync(arg.creature);
    return room.system.disabled === true && room.system.defenders.value[0] === arg.creature
      && !!wolf && wolf.getFlag("${M}", "status") === undefined
      && !!card && text.includes("Defenders lost: 0.")
      && text.includes("E2E Rest Menagerie was damaged");`,
    { ...pets, creature, card: "event" },
  );
  expect(gm.errors).toEqual([]);
});
