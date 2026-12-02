// Research at the lore rooms and the Gaming Hall, end to end with a GM and
// a player in two browsers, with facility items made by hand: the player
// gives a Library's topic when issuing research, the order finishes, the
// GM writes the answer in the hidden page and marks it answered, and the
// player reads it; a Pub's spies report is dropped from the Overview after
// the Turn Console counted it; the Trophy Room's trinket hunt finds
// nothing, then a Common item the GM picks in dnd5e's browser (the DMG
// table hidden, so the pick is the GM's); the Gaming Hall's winnings on
// fixed dice; research queued in the week plan asks its topic and a run
// replays it. Everything is named "E2E Lore" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, searchBrowser, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const ONES = 0.999;
/** A die face f of n comes from u with ceil((1 - u) * n) = f. */
const D2_ODD = 0.999; // 1
const D2_EVEN = 0.001; // 2
const D100_63 = 0.375; // 63: 2d6 x 10
const D6_4 = 0.4;
const D6_5 = 0.25;

interface Ctx {
  heroId: string;
  heroUuid: string;
  playerId: string;
  libraryId: string;
  pubId: string;
  trophyId: string;
  hallId: string;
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

const RESTORE = `
  if (globalThis.__e2eUniform) CONFIG.Dice.randomUniform = globalThis.__e2eUniform;
  if (globalThis.__e2eFromUuid) globalThis.fromUuid = globalThis.__e2eFromUuid;
`;

const CLEAN = `
  ${RESTORE}
  for (const a of [...foundry.applications.instances.values()])
    if (a.id?.startsWith("${M}-")) await a.close();
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E Lore")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.includes("E2E Lore") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
  for (const j of game.journal.filter((j) => j.name.includes("E2E Lore")))
    await j.delete();
  for (const f of game.folders.filter((f) => f.getFlag("${M}", "loreFolder") && f.contents.length === 0))
    await f.delete();
`;

/** The hero, its bastion actor, the waiting research and the last card. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const records = bastion?.getFlag("${M}", "orderRecords") ?? {};
  const requests = Object.values(bastion?.getFlag("${M}", "researchRequests") ?? {});
  const journal = game.journal.get(bastion?.getFlag("${M}", "loreJournal") ?? "");
  const cards = game.messages.contents.filter((m) => m.getFlag("${M}", "actorUuid") === hero.uuid);
  const last = cards.at(-1);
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

/** A bastion turn passes for the hero on the GM's client, with these dice. */
async function endTurn(dice: readonly number[] = []): Promise<void> {
  await fixDice(dice);
  await evaluate(
    gm.page,
    `await game.time.advance(7 * 86400);
    await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId));`,
    ctx,
  );
}

/** The player uses a room's order as from the sheet (dnd5e's own use). */
const useOrder = (roomKey: keyof Ctx, order: string): Promise<void> =>
  evaluate(
    player.page,
    `const room = game.actors.get(arg.heroId).items.get(arg[arg.key]);
    const activity = room.system.activities.find((a) => a.type === "order" && a.order === arg.order);
    activity.use();`,
    { ...ctx, key: roomKey, order },
  );

const dialogNamed = (page: Page, text: string) =>
  page.locator("dialog.application").filter({ hasText: text }).last();

/** Answers the research question that opened on the player's page. */
async function answerQuestion(
  room: string,
  fill: (dialog: ReturnType<typeof dialogNamed>) => Promise<void>,
): Promise<void> {
  const dialog = dialogNamed(player.page, `Research at ${room}`);
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await fill(dialog);
  await dialog.locator("button[data-action='ok']").click();
}

/** Clicks a button of the hero's latest card, on a page. */
const pressOnCard = (page: Page, selector: string): Promise<void> =>
  waitFor(
    page,
    `${STATE}
    const button = document.querySelector(
      \`#chat [data-message-id="\${last?.id}"] ${selector}\`);
    button?.click();
    return !!button;`,
  );

/** The player issues the Library's research with this topic; it is recorded. */
async function askLibrary(topic: string): Promise<void> {
  await useOrder("libraryId", "research");
  await answerQuestion("E2E Lore Library", (dialog) =>
    dialog.locator("input[name='topic']").fill(topic),
  );
  await waitFor(
    gm.page,
    `${STATE} return records[arg.libraryId]?.note?.topic === arg.topic;`,
    { ...ctx, topic },
  );
}

/** The GM writes in the first waiting question's page. */
const writeAnswer = (text: string): Promise<void> =>
  evaluate(
    gm.page,
    `${STATE}
    const page = await fromUuid(requests[0].pageUuid);
    await page.update({ "text.content": page.text.content + "<p>" + arg.text + "</p>" });`,
    { ...ctx, text },
  );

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
    const hero = await Actor.create({ name: "E2E Lore Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 }, system: { currency: { gp: 100 } } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Lore Wizard", type: "class", system: { levels: 13 } }]);
    const room = (name, subtype, order, size = "roomy") => ({ name, type: "facility", system: {
      type: { value: "special", subtype }, building: { built: true }, size, order,
      hirelings: { value: [], max: 1 } } });
    await hero.createEmbeddedDocuments("Item", [
      room("E2E Lore Library", "library", "research"),
      room("E2E Lore Pub", "pub", "research"),
      room("E2E Lore Trophy Room", "trophyRoom", "research"),
      room("E2E Lore Gaming Hall", "gamingHall", "trade", "vast"),
    ]);
    const named = (name) => hero.items.getName(name);
    const [library, pub, trophy, hall] = ["E2E Lore Library", "E2E Lore Pub",
      "E2E Lore Trophy Room", "E2E Lore Gaming Hall"].map(named);
    return { heroId: hero.id, heroUuid: hero.uuid, playerId, libraryId: library.id,
      pubId: pub.id, trophyId: trophy.id, hallId: hall.id };`,
  );
  // The bastion actor and auto-staffing.
  await waitFor(
    gm.page,
    `${STATE} return !!bastion && hero.items.get(arg.libraryId).system.hirelings.value.length === 1;`,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("a Library's topic, asked when issued, comes back as the GM's answer the player can read", async () => {
  // Arrange: the player gives the topic; the GM's client records it
  await askLibrary("The Crown of Horns");

  // Act: the order finishes
  await endTurn();

  // Assert: a hidden page in the hero's lore journal, waiting for the GM
  await waitFor(
    gm.page,
    `${STATE}
    const [request] = requests;
    const page = request?.pageUuid ? await fromUuid(request.pageUuid) : null;
    return request?.topic === "The Crown of Horns" && journal?.ownership[arg.playerId] === 2
      && page?.ownership.default === 0;`,
  );
  await waitFor(
    player.page,
    `${STATE}
    const page = await fromUuid(requests[0]?.pageUuid ?? "");
    return !!page && !page.testUserPermission(game.user, "OBSERVER");`,
  );
  await evaluate(
    player.page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, "overview");`,
    ctx,
  );
  const overview = player.page.locator(`#${M}-bastion-${ctx.heroId}`);
  await expect(overview).toContainText("Waiting for the GM", {
    timeout: 15_000,
  });
  await expect(overview).toContainText("The Crown of Horns");

  // Act: the GM writes the answer, then marks it answered on the card
  await writeAnswer("E2E Lore answer: three facts.");
  await pressOnCard(gm.page, `[data-ib-research="answered"]`);

  // Assert: the page shown to the player, with a link on the new card
  await waitFor(
    player.page,
    `${STATE}
    const page = journal?.pages.contents[0];
    const link = document.querySelector(
      \`#chat [data-message-id="\${last?.id}"] a.content-link[data-uuid="\${page?.uuid}"]\`);
    return requests.length === 0 && !!page?.testUserPermission(game.user, "OBSERVER")
      && page.text.content.includes("three facts") && !!link;`,
  );
  await expect(overview).not.toContainText("Waiting for the GM");
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("a Pub's spies report, counted on the Turn Console, is dropped from the GM's Overview", async () => {
  // Arrange: the player names a creature for the spies
  await useOrder("pubId", "research");
  await answerQuestion("E2E Lore Pub", (dialog) =>
    dialog.locator("input[name='creature']").fill("Strahd"),
  );
  await waitFor(
    gm.page,
    `${STATE} return records[arg.pubId]?.note?.creature === "Strahd";`,
  );
  await endTurn();
  await waitFor(
    gm.page,
    `${STATE} return requests.length === 1 && requests[0].kind === "spies";`,
  );
  await evaluate(gm.page, `game.modules.get("${M}").api.bastion.console();`);
  const badges = gm.page.locator(
    `#${M}-console details[data-ib-row="${ctx.heroUuid}"] summary .ib-badge`,
  );
  await expect(badges.filter({ hasText: "for the GM" })).toHaveText(
    "1 for the GM",
    { timeout: 15_000 },
  );

  // Act
  await evaluate(
    gm.page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, "overview");`,
    ctx,
  );
  const overview = gm.page.locator(`#${M}-bastion-${ctx.heroId}`);
  await overview.locator(`[data-ib-research="drop"]`).click();

  // Assert: the request gone, its page still hidden from players
  await waitFor(
    gm.page,
    `${STATE}
    const page = journal?.pages.contents.find((p) => p.name.includes("Strahd"));
    return requests.length === 0 && page?.ownership.default === 0;`,
  );
  expect(gm.errors).toEqual([]);
});

test("the Trophy Room's trinket hunt finds nothing, then a Common item the GM picks", async () => {
  // Arrange: the DMG table is out of reach, so the pick is the GM's
  const healing = await evaluate<string>(
    gm.page,
    `globalThis.__e2eFromUuid ??= globalThis.fromUuid;
    globalThis.fromUuid = (uuid, ...rest) => uuid.includes("dmgImplementsCom")
      ? Promise.resolve(null) : globalThis.__e2eFromUuid(uuid, ...rest);
    const index = await game.packs.get("dnd5e.equipment24").getIndex();
    return index.find((e) => e.name === "Potion of Healing")?.uuid ?? "";`,
  );
  const hunt = async (): Promise<void> => {
    await useOrder("trophyId", "research");
    await answerQuestion("E2E Lore Trophy Room", (dialog) =>
      dialog.locator("input[value='trinket']").check(),
    );
    await waitFor(
      gm.page,
      `${STATE} return records[arg.trophyId]?.note?.kind === "trinket";`,
    );
  };

  // Act: an odd roll, then an even one
  await hunt();
  await endTurn([D2_ODD]);
  await waitFor(
    gm.page,
    `${STATE} return last?.content.includes("found nothing") && requests.length === 0;`,
  );
  await hunt();
  await endTurn([D2_EVEN]);
  await waitFor(
    gm.page,
    `${STATE} return requests.length === 1 && requests[0].kind === "trinket";`,
  );
  await pressOnCard(gm.page, `[data-ib-research="pick"]`);
  const browser = gm.page.locator(".compendium-browser").last();
  await expect(browser).toBeVisible({ timeout: 20_000 });
  await searchBrowser(browser, "Potion of Healing");
  const item = browser.locator(`li.item[data-uuid="${healing}"]`);
  await expect(item).toBeVisible({ timeout: 20_000 });
  await item.locator("dnd5e-checkbox[name='selected']").click();
  await browser.locator("button[type='submit']").click();

  // Assert: in the Trophy Room's storage, the request gone
  await waitFor(
    gm.page,
    `${STATE}
    const box = bastion.items.find((i) => i.getFlag("${M}", "facilityUuid") === hero.items.get(arg.trophyId).uuid);
    const found = bastion.items.find((i) => i.name === "Potion of Healing");
    return requests.length === 0 && !!box && found?.system.container === box.id;`,
  );
  expect(gm.errors).toEqual([]);
});

test("the Gaming Hall's week wins the band's dice in gold, into the purse", async () => {
  // Arrange: Fully Stock ticked, which a Gaming Hall's trade ignores
  await evaluate(
    player.page,
    `const room = game.actors.get(arg.heroId).items.get(arg.hallId);
    const order = room.system.activities.find((a) => a.type === "order" && a.order === "trade");
    await order.use({ costs: { days: 7, gold: 300 }, trade: { stock: { stocked: true } } },
      { configure: false }, {});`,
    ctx,
  );
  await waitFor(
    gm.page,
    `${STATE}
    const ledger = Object.values(bastion.getFlag("${M}", "ledger") ?? {});
    return records[arg.hallId]?.order === "trade" && records[arg.hallId].trade.operation === null
      && records[arg.hallId].costGp === 0 && !ledger.some((e) => e.facilityId === arg.hallId);`,
  );
  const before = await evaluate<number>(
    gm.page,
    `${STATE} return bastion.system.currency.gp;`,
    ctx,
  );

  // Act: 63 on the d100 rolls 2d6, a 4 and a 5
  await endTurn([D100_63, D6_4, D6_5]);

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return bastion.system.currency.gp === ${String(before + 90)}
      && last?.getFlag("${M}", "card") === "winnings";`,
  );
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});

test("research queued in the week plan asks its topic, and a run replays it", async () => {
  // Arrange: the player queues the Library's research from the Plan tab
  await evaluate(
    player.page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, "plan");`,
    ctx,
  );
  const window = player.page.locator(`#${M}-bastion-${ctx.heroId}`);
  await window
    .locator(`[data-ib-plan-queue][data-ib-plan-room="${ctx.libraryId}"]`)
    .click();
  await answerQuestion("E2E Lore Library", (dialog) =>
    dialog.locator("input[name='topic']").fill("The Hand of Vecna"),
  );
  await waitFor(
    gm.page,
    `const plan = game.actors.get(arg.heroId).getFlag("${M}", "weekPlan")?.[arg.libraryId];
    return plan?.queue[0]?.note?.topic === "The Hand of Vecna";`,
  );

  // Act: one week from the Turn Console
  await fixDice([]);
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
  await expect(run).toContainText("Done: 1 week(s) played", {
    timeout: 30_000,
  });

  // Assert: the research ran with its topic and now waits for the GM
  await waitFor(
    gm.page,
    `${STATE} return requests.some((r) => r.topic === "The Hand of Vecna");`,
  );
  expect(gm.errors).toEqual([]);
  expect(player.errors).toEqual([]);
});
