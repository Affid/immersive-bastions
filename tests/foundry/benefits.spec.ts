// Benefits, end to end with a GM and a player in two browsers, with
// facility items made by hand: the player puts a drink on tap from the
// Rooms tab (once a turn), pours it for their character through the GM's
// client, and the effect ends a day later; the player picks the trainer,
// the Empower order finishes, and the player says who trained from the
// card, with a skill; Fortify Self finishes on fixed dice, and is voided
// when the owner is away. Everything is named "E2E Benefits" and deleted.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const ONES = 0.999;
/** A die face f of n comes from u with ceil((1 - u) * n) = f. */
const D6_3 = 0.55;
const D6_5 = 0.25;

interface Ctx {
  heroId: string;
  heroUuid: string;
  pubId: string;
  yardId: string;
  chamberId: string;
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
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E Benefits")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.includes("E2E Benefits") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
`;

/** The hero, its bastion actor and the benefits on the hero. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const benefits = hero.effects.filter((e) => e.getFlag("${M}", "benefit"));
  const slot = (s) => benefits.find((e) => e.getFlag("${M}", "benefit")?.slot === s);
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

/** The hero's Bastion window on the player's page, on a tab. */
async function openTab(tab: string) {
  await evaluate(
    player.page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, arg.tab);`,
    { ...ctx, tab },
  );
  const window = player.page.locator(`#${M}-bastion-${ctx.heroId}`);
  await expect(window).toBeVisible({ timeout: 15_000 });
  return window;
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
    const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({ name: "E2E Benefits Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 },
      system: { attributes: { movement: { speeds: { walk: 30 } } } } });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Benefits Fighter", type: "class", system: { levels: 13 } }]);
    const room = (name, subtype, size, order = "") => ({ name, type: "facility", system: {
      type: { value: "special", subtype }, building: { built: true }, size, order,
      hirelings: { value: [], max: 1 } } });
    await hero.createEmbeddedDocuments("Item", [
      room("E2E Benefits Pub", "pub", "roomy", "research"),
      room("E2E Benefits Yard", "trainingArea", "vast", "empower"),
      room("E2E Benefits Chamber", "meditationChamber", "cramped", "empower"),
    ]);
    const named = (name) => hero.items.getName(name).id;
    return { heroId: hero.id, heroUuid: hero.uuid, pubId: named("E2E Benefits Pub"),
      yardId: named("E2E Benefits Yard"), chamberId: named("E2E Benefits Chamber") };`,
  );
  await waitFor(
    gm.page,
    `${STATE} return !!bastion && hero.items.get(arg.pubId).system.hirelings.value.length === 1;`,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("a drink goes on tap once a turn, is poured for the hero, and ends a day later", async () => {
  // Arrange: the player puts Kiss of the Spider Queen on tap
  const rooms = await openTab("rooms");
  await rooms
    .locator(`select[data-ib-mode-of="${ctx.pubId}"]`)
    .selectOption("spider");
  await rooms.locator(`[data-ib-room-mode="${ctx.pubId}"]`).click();
  await waitFor(
    player.page,
    `const pub = game.actors.get(arg.heroId).items.get(arg.pubId);
    return pub.getFlag("${M}", "drinks")?.value[0] === "spider";`,
  );
  await expect(
    rooms.locator(`select[data-ib-mode-of="${ctx.pubId}"]`),
  ).toHaveCount(0);

  // Act: the player pours it for the hero
  await rooms
    .locator(`[data-ib-room-pour="${ctx.pubId}"][data-ib-drink="spider"]`)
    .click();
  const pour = dialogNamed(player.page, "Pour Kiss of the Spider Queen");
  await expect(pour).toBeVisible({ timeout: 15_000 });
  await pour.locator(`input[value="${ctx.heroUuid}"]`).check();
  await pour.locator("button[data-action='ok']").click();

  // Assert: the effect on the hero, then gone after a day
  await waitFor(
    gm.page,
    `${STATE} const e = slot("drink.spider");
    const m = hero.system.attributes.movement;
    const climb = Number(m.speeds?.climb ?? m.climb ?? 0);
    const walk = Number(m.speeds?.walk ?? m.walk ?? 0);
    globalThis.__e2eClimb = { climb, walk };
    return !!e && climb > 0 && climb === walk;`,
  );
  await evaluate(gm.page, `await game.time.advance(86400 + 60);`);
  await waitFor(gm.page, `${STATE} return !slot("drink.spider");`);
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("the player says who trained from the card, with a skill", async () => {
  // Arrange: Skills Expert, then Empower, recorded by the GM's client
  const rooms = await openTab("rooms");
  await rooms
    .locator(`select[data-ib-mode-of="${ctx.yardId}"]`)
    .selectOption("skills");
  await rooms.locator(`[data-ib-room-mode="${ctx.yardId}"]`).click();
  await waitFor(
    player.page,
    `const yard = game.actors.get(arg.heroId).items.get(arg.yardId);
    if (yard.getFlag("${M}", "trainer") !== "skills") return false;
    const order = yard.system.activities.find((a) => a.type === "order" && a.order === "empower");
    return !!(await order?.use({ costs: { days: 7, gold: 0 } }, { configure: false }, {}));`,
  );
  await waitFor(
    gm.page,
    `${STATE} return bastion.getFlag("${M}", "orderRecords")?.[arg.yardId]?.trainer === "skills";`,
  );

  // Act: the order finishes; the player answers from the card
  await endTurn();
  await waitFor(
    player.page,
    `${STATE}
    const button = document.querySelector(
      \`#chat [data-message-id="\${last?.id}"] [data-ib-train]\`);
    button?.click();
    return !!button;`,
  );
  const train = dialogNamed(player.page, "Who trained at E2E Benefits Yard?");
  await expect(train).toBeVisible({ timeout: 15_000 });
  const heroRow = train
    .locator(".form-group")
    .filter({ hasText: "E2E Benefits Hero" });
  await heroRow.locator("input[type='checkbox']").check();
  await heroRow.locator("select").selectOption("ste");
  await train.locator("button[data-action='ok']").click();

  // Assert: the 7-day effect with Stealth, the choice gone
  await waitFor(
    gm.page,
    `${STATE} const e = slot("training");
    return !!e && e.system.changes[0]?.key === "system.skills.ste.value"
      && e.duration.units === "days" && e.duration.value === 7
      && Object.keys(bastion.getFlag("${M}", "trainings") ?? {}).length === 0;`,
  );
  expect(player.errors).toEqual([]);
});

test("Fortify Self finishes after 7 days, and is voided when the owner is away", async () => {
  // Arrange
  const rooms = await openTab("rooms");
  await rooms.locator(`[data-ib-room-meditate="${ctx.chamberId}"]`).click();
  await waitFor(
    gm.page,
    `${STATE} return bastion.getFlag("${M}", "meditation")?.facilityId === arg.chamberId;`,
  );

  // Act: a 3 and a 5 on the d6: Constitution and Wisdom
  await endTurn([D6_3, D6_5]);

  // Assert
  await waitFor(
    gm.page,
    `${STATE} const e = slot("fortify");
    return !!e && bastion.getFlag("${M}", "meditation") === undefined
      && e.system.changes.map((c) => c.key).join() ===
        "system.abilities.con.save.roll.mode,system.abilities.wis.save.roll.mode";`,
  );

  // Act: again, but the owner is away when the days are counted
  await rooms.locator(`[data-ib-room-meditate="${ctx.chamberId}"]`).click();
  await waitFor(
    gm.page,
    `${STATE} return !!bastion.getFlag("${M}", "meditation");`,
  );
  await evaluate(
    gm.page,
    `${STATE} await bastion.setFlag("${M}", "presence", { away: true });`,
    ctx,
  );
  await endTurn();

  // Assert
  await waitFor(
    gm.page,
    `${STATE} return bastion.getFlag("${M}", "meditation") === undefined
      && cards.some((m) => m.content.includes("meditation is lost"));`,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});
