// The setting books' rooms, part 2 (docs/PLAN-FAERUN-ROOMS.md), end to end
// with a GM and a player in two browsers, the Heroes of Faerûn rooms made
// by hand with the book's identifiers (the book itself is never needed):
// the Harper Hideout's d2, odd and even, and its trainees' 7-day skills
// beside a Training Area's; the Noble Residence's question when issued, no
// Heroic Inspiration while its Recruit runs, the noble's news as a hidden
// page and a request for the GM, then Inspiration after a long rest; the
// Red Wizard Necropolis's undead defenders, refused when full, one
// destroyed in an attack rising again 14 days later; the Tournament
// Field's knight taking a die off that attack, and its renown with dnd5e's
// Renown off and on; the Amethyst Dragon Den's resistance and the
// Zhentarim Travel Station's advantage and travel pace. "Confirm event
// effects" is off, the event table cleared and no event rolled at a quiet
// turn's end while it runs, the dice fixed; everything is named
// "E2E Faerun" and deleted afterwards; the settings are put back.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const DAY = 86_400;
/** A die face f of n comes from u with ceil((1 - u) * n) = f. */
const D2_ONE = 0.9;
const D2_TWO = 0.1;
const D6_SIX = 0.001;
/** The module's own d100 (the event table cleared): 54 is an Attack. */
const ATTACK = 0.465;
/** Every die past the list rolls a 1. */
const ONES = 0.999;

type RoomKey =
  | "denId"
  | "hideoutId"
  | "yardId"
  | "residenceId"
  | "fieldId"
  | "necropolisId"
  | "stationId";

interface Ctx extends Record<RoomKey, string> {
  heroId: string;
  heroUuid: string;
  friendId: string;
  playerId: string;
  saved: Record<string, unknown>;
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

const CLOSE_WINDOWS = `
  for (const a of [...foundry.applications.instances.values()])
    if (a.id?.startsWith("${M}-")) await a.close();
`;

/**
 * Only the spec's own: its characters' cards, lore journals, actors and
 * folders, and their bastions' entries in the GM's state.
 */
const CLEAN = `
  ${RESTORE_DICE}
  ${CLOSE_WINDOWS}
  const ours = game.actors.filter((a) => a.name.startsWith("E2E Faerun"));
  const heroes = new Set(ours.map((a) => a.uuid));
  const heroIds = new Set(ours.map((a) => a.id));
  const bastionIds = ours.map((a) => a.getFlag("${M}", "bastionActor")).filter(Boolean);
  const cards = game.messages.filter((m) => heroes.has(m.getFlag("${M}", "actorUuid")) || heroIds.has(m.speaker?.actor));
  if (cards.length > 0) await ChatMessage.deleteDocuments(cards.map((m) => m.id));
  const own = game.actors.filter((a) => heroes.has(a.getFlag("${M}", "ownerUuid")));
  for (const id of own.map((a) => a.getFlag("${M}", "loreJournal")).filter(Boolean))
    await game.journal.get(id)?.delete();
  for (const a of [...ours, ...own]) if (game.actors.has(a.id)) await a.delete();
  for (const f of game.folders.filter((f) => heroes.has(f.getFlag("${M}", "folderOf")))) await f.delete();
  for (const f of game.folders.filter((f) => f.getFlag("${M}", "loreFolder") && f.contents.length === 0))
    await f.delete();
  const state = game.settings.get("${M}", "bastionState") ?? {};
  if (bastionIds.some((id) => id in state))
    await game.settings.set("${M}", "bastionState",
      Object.fromEntries(Object.entries(state).filter(([id]) => !bastionIds.includes(id))));
`;

/** The hero, the friend, the bastion, its records, benefits and cards. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const friend = game.actors.get(arg.friendId);
  const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const records = bastion?.getFlag("${M}", "orderRecords") ?? {};
  const room = (key) => hero.items.get(arg[key]);
  const benefit = (actor, slot) => actor.effects.find((e) => e.getFlag("${M}", "benefit")?.slot === slot);
  const trainings = Object.values(bastion?.getFlag("${M}", "trainings") ?? {});
  const requests = Object.values(bastion?.getFlag("${M}", "researchRequests") ?? {});
  const cards = game.messages.contents.filter((m) => m.getFlag("${M}", "actorUuid") === hero.uuid);
  const said = (text) => cards.some((m) => m.content.includes(text));
  const rests = cards.filter((m) => m.getFlag("${M}", "card") === "rest");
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

/** The GM's turn count of the hero's bastion. */
const turnCount = (): Promise<number> =>
  evaluate<number>(
    gm.page,
    `${STATE} return game.settings.get("${M}", "bastionState")?.[bastion.id]?.turn ?? 0;`,
    ctx,
  );

/**
 * A bastion turn passes for the hero on the GM's client, with these dice;
 * done when the GM's client has closed the turn.
 */
async function endTurn(dice: readonly number[] = []): Promise<void> {
  await fixDice(dice);
  const turn = await turnCount();
  await evaluate(
    gm.page,
    `await game.time.advance(7 * ${String(DAY)});
    await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId));`,
    ctx,
  );
  await expect.poll(turnCount, { timeout: 30_000 }).toBeGreaterThan(turn);
}

/** Issues an order through dnd5e's own use, without its dialog. */
const ISSUE = `
  const f = game.actors.get(arg.heroId).items.get(arg[arg.room]);
  const a = f.system.activities.find((x) => x.type === "order" && x.order === arg.order);
  const r = await a.use({ costs: { days: 7, gold: 0 } }, { configure: false }, {});
  return !!r;
`;

const issue = (room: RoomKey, order: string): Promise<boolean> =>
  evaluate<boolean>(player.page, ISSUE, { ...ctx, room, order });

/** The GM's client recorded the room's order, issued at this world time. */
const recorded = (room: RoomKey, order: string): Promise<void> =>
  waitFor(
    gm.page,
    `${STATE} const record = records[arg[arg.room]];
    return room(arg.room).system.progress.order === arg.order && record?.order === arg.order
      && record.issuedAt === game.time.worldTime;`,
    { ...ctx, room, order },
  );

/** Issues the order on the player's page; the GM's client records it. */
async function issueRecorded(room: RoomKey, order: string): Promise<void> {
  expect(await issue(room, order)).toBe(true);
  await recorded(room, order);
}

const dialogNamed = (page: Page, text: string): Locator =>
  page.locator("dialog.application").filter({ hasText: text }).last();

/** The player opens the training's "Who trained?" from its card. */
async function openTrainees(room: RoomKey, name: string): Promise<Locator> {
  await waitFor(
    player.page,
    `${STATE} const training = trainings.find((t) => t.facilityId === arg[arg.room]);
    const button = training && document.querySelector(\`#chat [data-ib-train="\${training.id}"]\`);
    button?.click();
    return !!button;`,
    { ...ctx, room },
  );
  const dialog = dialogNamed(player.page, `Who trained at ${name}?`);
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  return dialog;
}

/** Ticks a character in the "Who trained?" dialog, with a skill. */
async function tick(dialog: Locator, name: string, skill: string) {
  const row = dialog.locator(".form-group").filter({ hasText: name });
  await row.locator("input[type='checkbox']").check();
  await row.locator("select").selectOption(skill);
}

/** A long rest at the bastion on the player's page; its card arrives. */
async function longRestAtBastion(): Promise<void> {
  const before = await evaluate<number>(
    gm.page,
    `${STATE} return rests.length;`,
    ctx,
  );
  await evaluate(
    player.page,
    `await game.actors.get(arg.heroId).longRest({ dialog: false, chat: false,
      advanceTime: false, newDay: false, "${M}": { atBastion: true } });`,
    ctx,
  );
  await waitFor(gm.page, `${STATE} return rests.length > arg.before;`, {
    ...ctx,
    before,
  });
}

/** The newest rest card's text, and whether the hero is inspired. */
const lastRest = (): Promise<{ text: string; inspired: boolean }> =>
  evaluate(
    gm.page,
    `${STATE} return { text: rests.at(-1)?.content ?? "",
      inspired: hero.system.attributes.inspiration === true };`,
    ctx,
  );

/** The hero's Bastion window on the player's page, on its Facilities tab. */
async function openRooms(): Promise<Locator> {
  await evaluate(
    player.page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, "rooms");`,
    ctx,
  );
  const window = player.page.locator(`#${M}-bastion-${ctx.heroId}`);
  await expect(window).toBeVisible({ timeout: 15_000 });
  return window;
}

const closeWindows = (page: Page): Promise<void> =>
  evaluate(page, CLOSE_WINDOWS);

const setRenown = (on: boolean): Promise<void> =>
  evaluate(
    gm.page,
    `await game.settings.set("dnd5e", "renownScore", arg);`,
    on,
  );

function expectNoErrors(): void {
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
}

/**
 * The settings as they were, then as this spec needs them: events apply
 * at once from the module's own d100, none at a quiet turn's end (so the
 * dice go where the tests say), staff hired, bastions on.
 */
const SETTINGS = `
  const plain = (s) => foundry.utils.deepClone(s.toObject?.() ?? s);
  const saved = {
    table: game.settings.get("${M}", "eventTable"),
    confirm: game.settings.get("${M}", "confirmEvents"),
    rollOnAuto: game.settings.get("${M}", "rollOnAutoMaintain"),
    autoStaff: game.settings.get("${M}", "autoStaff"),
    renown: game.settings.get("dnd5e", "renownScore"),
    bastions: plain(game.settings.get("dnd5e", "bastionConfiguration")),
  };
  await game.settings.set("${M}", "eventTable", "");
  await game.settings.set("${M}", "confirmEvents", false);
  await game.settings.set("${M}", "rollOnAutoMaintain", false);
  await game.settings.set("${M}", "autoStaff", true);
  if (!saved.bastions.enabled)
    await game.settings.set("dnd5e", "bastionConfiguration", { ...saved.bastions, enabled: true });
`;

const RESTORE_SETTINGS = `
  const saved = arg.saved;
  await game.settings.set("${M}", "eventTable", saved.table);
  await game.settings.set("${M}", "confirmEvents", saved.confirm);
  await game.settings.set("${M}", "rollOnAutoMaintain", saved.rollOnAuto);
  await game.settings.set("${M}", "autoStaff", saved.autoStaff);
  await game.settings.set("dnd5e", "renownScore", saved.renown);
  await game.settings.set("dnd5e", "bastionConfiguration", saved.bastions);
`;

/** The player's hero with the book's six rooms and a Training Area; a friend. */
const MAKE = `
  const playerId = game.users.getName("Player1").id;
  const friendOwner = game.users.getName("Player2").id;
  const hero = await Actor.create({ name: "E2E Faerun Hero", type: "character",
    ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 5000 } } });
  await hero.createEmbeddedDocuments("Item", [{ name: "E2E Faerun Fighter", type: "class", system: { levels: 13 } }]);
  const friend = await Actor.create({ name: "E2E Faerun Friend", type: "character",
    ownership: { default: 0, [friendOwner]: 3 } });
  const room = (name, identifier, subtype, order, size) => ({ name, type: "facility", system: {
    identifier, type: { value: "special", subtype }, building: { built: true }, size, order,
    hirelings: { value: [], max: 1 } } });
  await hero.createEmbeddedDocuments("Item", [
    room("E2E Faerun Den", "amethyst-dragon-den", "", "empower", "roomy"),
    room("E2E Faerun Hideout", "harper-hideout", "", "empower", "roomy"),
    { ...room("E2E Faerun Yard", "", "trainingArea", "empower", "vast"),
      flags: { "${M}": { trainer: "skills" } } },
    room("E2E Faerun Residence", "lords-alliance-noble-residence", "", "recruit", "roomy"),
    room("E2E Faerun Field", "order-of-the-gauntlet-tournament-field", "", "empower", "vast"),
    // Made without its places, as a GM may: the book's 8 apply.
    room("E2E Faerun Necropolis", "red-wizard-necropolis", "", "recruit", "roomy"),
    room("E2E Faerun Station", "zhentarim-travel-station", "", "research", "roomy"),
  ]);
  const id = (name) => hero.items.getName(name).id;
  return { heroId: hero.id, heroUuid: hero.uuid, friendId: friend.id, playerId,
    denId: id("E2E Faerun Den"), hideoutId: id("E2E Faerun Hideout"), yardId: id("E2E Faerun Yard"),
    residenceId: id("E2E Faerun Residence"), fieldId: id("E2E Faerun Field"),
    necropolisId: id("E2E Faerun Necropolis"), stationId: id("E2E Faerun Station"), saved };
`;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(gm.page, `${CLEAN} ${SETTINGS} ${MAKE}`);
  // The bastion actor, and the Tournament Field's knight hired.
  await waitFor(
    gm.page,
    `${STATE} return !!bastion && room("fieldId").system.hirelings.value.length === 1;`,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, `${CLEAN} ${RESTORE_SETTINGS}`, ctx);
  // Unset when the setup failed before the player joined.
  await (player as Visitor | undefined)?.close();
  await gm.close();
});

test("no Harper comes to the Harper Hideout on an odd d2, so nobody trains", async () => {
  // Arrange
  await issueRecorded("hideoutId", "empower");

  // Act
  await endTurn([D2_ONE]);

  // Assert: the card says so; no training waits, no benefit given
  await waitFor(
    gm.page,
    `${STATE} return room("hideoutId").system.progress.order === ""
      && said("No Harper came to E2E Faerun Hideout (d2: 1)");`,
  );
  const left = await evaluate<{ trainings: number; benefit: boolean }>(
    gm.page,
    `${STATE} return { trainings: trainings.length,
      benefit: !!benefit(hero, "room.harper-hideout") };`,
    ctx,
  );
  expect(left).toEqual({ trainings: 0, benefit: false });
  expectNoErrors();
});

test("a Harper's trainees each pick Deception, Investigation or Performance for 7 days, beside a Training Area's training", async () => {
  // Arrange: the Training Area's Skills Expert and the Harper train the same week
  await issueRecorded("yardId", "empower");
  await issueRecorded("hideoutId", "empower");
  await endTurn([D2_TWO]);
  await waitFor(
    gm.page,
    `${STATE} return said("A Harper came to E2E Faerun Hideout (d2: 2)") && trainings.length === 2;`,
  );
  const yard = await openTrainees("yardId", "E2E Faerun Yard");
  await tick(yard, "E2E Faerun Hero", "ste");
  await yard.locator("button[data-action='ok']").click();
  await waitFor(gm.page, `${STATE} return !!benefit(hero, "training");`);

  // Act: the player ticks the hero and the friend at the Hideout
  const hideout = await openTrainees("hideoutId", "E2E Faerun Hideout");
  const skills = await hideout
    .locator(".form-group")
    .filter({ hasText: "E2E Faerun Hero" })
    .locator("select option")
    .evaluateAll((options) =>
      options.map((o) => (o as HTMLOptionElement).value),
    );
  await tick(hideout, "E2E Faerun Hero", "dec");
  await tick(hideout, "E2E Faerun Friend", "prf");
  await hideout.locator("button[data-action='ok']").click();

  // Assert: the Harper's three skills; 7-day proficiency for each trainee,
  // the hero's Training Area training kept
  expect(skills).toEqual(["dec", "inv", "prf"]);
  await waitFor(
    gm.page,
    `${STATE}
    const week = (e) => e?.duration.units === "days" && e.duration.value === 7;
    const skill = (e) => e?.system.changes[0]?.key;
    const heroHarper = benefit(hero, "room.harper-hideout");
    const friendHarper = benefit(friend, "room.harper-hideout");
    const yard = benefit(hero, "training");
    return week(heroHarper) && skill(heroHarper) === "system.skills.dec.value"
      && week(friendHarper) && skill(friendHarper) === "system.skills.prf.value"
      && skill(yard) === "system.skills.ste.value"
      && hero.system.skills.dec.value >= 1 && trainings.length === 0;`,
  );
  expectNoErrors();
});

test("the Noble Residence's Recruit asks whom and from where when issued, and gives no Inspiration while it runs", async () => {
  // Arrange
  await evaluate(
    gm.page,
    `${STATE} await hero.update({ "system.attributes.inspiration": false });`,
    ctx,
  );

  // Act: the player uses the order as from the sheet
  await evaluate(
    player.page,
    `const residence = game.actors.get(arg.heroId).items.get(arg.residenceId);
    residence.system.activities.find((a) => a.type === "order" && a.order === "recruit").use();`,
    ctx,
  );
  const dialog = dialogNamed(
    player.page,
    "Invite a noble to E2E Faerun Residence",
  );
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.locator("input[name='who']").fill("Manshoon");
  await dialog.locator("input[name='place']").fill("Waterdeep");
  await dialog.locator("button[data-action='ok']").click();

  // Assert: recorded with the book's 14 days, and on the room's card
  await waitFor(
    gm.page,
    `${STATE} const note = records[arg.residenceId]?.note;
    return records[arg.residenceId]?.order === "recruit" && note?.kind === "news"
      && note.who === "Manshoon" && note.place === "Waterdeep"
      && room("residenceId").system.progress.max === 14;`,
  );
  const rooms = await openRooms();
  await expect(rooms).toContainText("News asked: Manshoon. From: Waterdeep.");
  await closeWindows(player.page);

  // Act: a long rest at the bastion while the noble has the rooms
  await longRestAtBastion();

  // Assert
  const rest = await lastRest();
  expect(rest.inspired).toBe(false);
  expect(rest.text).not.toContain("Heroic Inspiration");
  expectNoErrors();
});

test("a noble comes on an even d2 at the Recruit's end: a hidden page and a news request for the GM, then Inspiration after a long rest", async () => {
  // Act: the 14 days pass; the d2 rolls a 2
  await endTurn();
  await endTurn([D2_TWO]);

  // Assert: a page in the hero's lore journal, hidden from the player
  await waitFor(
    gm.page,
    `${STATE}
    const news = requests.find((r) => r.kind === "news");
    const page = news?.pageUuid ? await fromUuid(news.pageUuid) : null;
    return news?.topic === "Manshoon" && page?.ownership.default === 0
      && page.parent.id === bastion.getFlag("${M}", "loreJournal")
      && page.text.content.includes("Waterdeep")
      && said("A noble came to E2E Faerun Residence (d2: 2)");`,
  );
  await waitFor(
    player.page,
    `${STATE} const news = requests.find((r) => r.kind === "news");
    const page = await fromUuid(news?.pageUuid ?? "");
    return !!page && !page.testUserPermission(game.user, "OBSERVER");`,
  );
  // The GM's card carries the request's buttons
  await waitFor(
    gm.page,
    `${STATE} const news = requests.find((r) => r.kind === "news");
    const card = cards.find((m) => m.getFlag("${M}", "requestId") === news?.id);
    return !!document.querySelector(\`#chat [data-message-id="\${card?.id}"] [data-ib-research="answered"]\`);`,
  );

  // Act: the rooms are the owner's again
  await longRestAtBastion();

  // Assert
  const rest = await lastRest();
  expect(rest.inspired).toBe(true);
  expect(rest.text).toContain("Heroic Inspiration");
  expectNoErrors();
});

test("the Necropolis's Recruit raises 4 undead defenders a time, 8 at most, and is refused when full", async () => {
  // Act: two recruits, a turn each, then a third
  await issueRecorded("necropolisId", "recruit");
  await endTurn();
  await waitFor(
    gm.page,
    `${STATE} return room("necropolisId").system.defenders.value.length === 4;`,
  );
  await issueRecorded("necropolisId", "recruit");
  await endTurn();
  await waitFor(
    gm.page,
    `${STATE} return room("necropolisId").system.defenders.value.length === 8;`,
  );
  const third = await issue("necropolisId", "recruit");

  // Assert: refused with the count; the undead are one actor of their own
  expect(third).toBe(false);
  await expect(
    player.page.locator("#notifications .notification", {
      hasText: "E2E Faerun Necropolis is full: 8 of 8 defenders.",
    }),
  ).toBeVisible();
  const undead = await evaluate<{
    max: number;
    actors: number;
    name: string;
    order: string;
  }>(
    gm.page,
    `${STATE} const necropolis = room("necropolisId");
    const uuids = new Set(necropolis.system.defenders.value);
    const [uuid] = uuids;
    return { max: necropolis.system.defenders.max, actors: uuids.size,
      name: fromUuidSync(uuid)?.name ?? "", order: necropolis.system.progress.order };`,
    ctx,
  );
  expect(undead).toEqual({
    max: 8,
    actors: 1,
    name: "Undead Defender (E2E Faerun Hero)",
    order: "",
  });
  expectNoErrors();
});

test("an attack rolls a die fewer for the Tournament Field's knight, and an undead defender it destroys rises again 14 days later", async () => {
  // Arrange: an Attack; of its five dice, one is a 1
  await fixDice([ATTACK, ONES, D6_SIX, D6_SIX, D6_SIX, D6_SIX]);

  // Act
  const kind = await evaluate<string>(
    gm.page,
    `return game.modules.get("${M}").api.bastion.rollEvent(arg.heroUuid);`,
    ctx,
  );

  // Assert: the knight's line and five dice; one undead lost, recorded
  expect(kind).toBe("attack");
  await waitFor(
    gm.page,
    `${STATE} const attack = cards.filter((m) => m.getFlag("${M}", "event") === "attack").at(-1);
    return !!attack?.content.includes("The knight at E2E Faerun Field rallies the defenders")
      && attack.content.includes("Rolled 5d6: 1, 6, 6, 6, 6.")
      && room("necropolisId").system.defenders.value.length === 7
      && JSON.stringify(bastion.getFlag("${M}", "undeadReturns")?.[arg.necropolisId]) === "[14]";`,
  );
  const rooms = await openRooms();
  await expect(rooms).toContainText(
    "Coming back: 1 undead defender(s), in 14 day(s).",
  );
  await closeWindows(player.page);

  // Act: 14 days pass
  await endTurn();
  await waitFor(
    gm.page,
    `${STATE} return JSON.stringify(bastion.getFlag("${M}", "undeadReturns")?.[arg.necropolisId]) === "[7]";`,
  );
  await endTurn();

  // Assert: back in its place, nothing left to come back
  await waitFor(
    gm.page,
    `${STATE} return room("necropolisId").system.defenders.value.length === 8
      && said("1 undead defender(s) rose again and took their places in E2E Faerun Necropolis.")
      && bastion.getFlag("${M}", "undeadReturns")?.[arg.necropolisId] === undefined;`,
  );
  expectNoErrors();
});

test("the tournament's end raises the owner's renown: a card with dnd5e's Renown off, and a renown item with it on", async () => {
  // Arrange: Renown off
  await setRenown(false);
  await issueRecorded("fieldId", "empower");

  // Act: 14 days
  await endTurn();
  await endTurn();

  // Assert: the card alone
  await waitFor(
    gm.page,
    `${STATE} return room("fieldId").system.progress.order === ""
      && said("Order of the Gauntlet rose by 1. Note it on the character.");`,
  );
  const before = await evaluate<number>(
    gm.page,
    `${STATE} return hero.items.filter((i) => i.type === "renown").length;`,
    ctx,
  );

  // Act: Renown on, another tournament
  await setRenown(true);
  await issueRecorded("fieldId", "empower");
  await endTurn();
  await endTurn();

  // Assert: dnd5e's renown item for the Order, and its card
  expect(before).toBe(0);
  await waitFor(
    gm.page,
    `${STATE} const renown = hero.items.filter((i) => i.type === "renown");
    const modifiers = renown[0]?.toObject().system.modifiers;
    return renown.length === 1 && renown[0].name === "+1 Order of the Gauntlet"
      && JSON.stringify(modifiers) === JSON.stringify([{ faction: "order-of-the-gauntlet", value: 1 }])
      && said("Renown tab");`,
  );
  expectNoErrors();
});

test("the Den gives psychic resistance for 7 days and the Station advantage on Survival with no end; a long rest names the travel pace", async () => {
  // Arrange
  await issueRecorded("denId", "empower");
  await issueRecorded("stationId", "research");

  // Act
  await endTurn();
  await longRestAtBastion();

  // Assert: the owner at the bastion gets both, and the rest card its line
  await waitFor(
    gm.page,
    `${STATE}
    const den = benefit(hero, "room.amethyst-dragon-den");
    const recon = benefit(hero, "room.zhentarim-travel-station");
    const [resist] = den?.system.changes ?? [];
    const [survival] = recon?.system.changes ?? [];
    return resist?.key === "system.traits.dr.value" && resist.value === "psychic"
      && den.duration.units === "days" && den.duration.value === 7
      && survival?.key === "system.skills.sur.roll.mode"
      && recon.isTemporary === false && recon.duration.remaining === Infinity
      && hero.system.traits.dr.value.has("psychic") && hero.system.skills.sur.roll.mode === 1;`,
  );
  const rest = await lastRest();
  expect(rest.text).toContain("travel pace can be one step faster");
  expectNoErrors();
});
