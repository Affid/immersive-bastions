// Bastion turns end to end in this project's Foundry world, as the GM:
// Maintain and its event, refused orders, absence, the turn boundary and
// the panel on dnd5e's Bastion tab. Everything is named "E2E Turns" and
// deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";

interface Ctx {
  heroId: string;
  heroUuid: string;
  facilityId: string;
}

let gm: Visitor;
let ctx: Ctx;

function evaluate<T>(
  page: Page,
  script: string,
  arg: unknown = null,
): Promise<T> {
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

/**
 * Only the spec's own: its hero, the hero's actors and folder, and the
 * lore journal its bastion records. The shared "Bastion lore" folder
 * stays: other characters' journals may be in it.
 */
const CLEAN = `
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E Turns")).map((a) => a.uuid));
  const own = game.actors.filter((a) => heroes.has(a.getFlag("${M}", "ownerUuid")));
  for (const id of own.map((a) => a.getFlag("${M}", "loreJournal")).filter(Boolean))
    await game.journal.get(id)?.delete();
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Turns") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
  for (const f of game.folders.filter((f) => heroes.has(f.getFlag("${M}", "folderOf")))) await f.delete();
`;

/** The hero's bastion actor and its turn record. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const record = storage?.getFlag("${M}", "turnRecord") ?? { mode: "undecided" };
`;

/** "Confirm event effects" as it was; this spec tests events' effects. */
let confirm: unknown;

/**
 * Events apply at once here; event-confirm.spec.ts holds them. Maintain
 * rolls its event at once too, with "Players can change orders" off
 * (order-changes.spec.ts tests it on).
 */
async function confirmOff(page: Page): Promise<void> {
  confirm = await evaluate(
    page,
    `const was = [game.settings.get("${M}", "confirmEvents"), game.settings.get("${M}", "changeOrders")];
    await game.settings.set("${M}", "confirmEvents", false);
    await game.settings.set("${M}", "changeOrders", false);
    return was;`,
  );
}

const confirmBack = (page: Page): Promise<unknown> =>
  evaluate(
    page,
    `const [events, orders] = arg ?? [true, true];
    await game.settings.set("${M}", "confirmEvents", events);
    await game.settings.set("${M}", "changeOrders", orders);`,
    confirm,
  );

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  await confirmOff(gm.page);
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    // dnd5e shows the Bastion tab only with bastions switched on.
    // Every die rolls its highest face on this page (a draw u gives the
    // face ceil((1 - u) x faces), so 0.001 is the top face). Each Bastion
    // Event is then 100, Treasure, whose own 100 is a Rare magic item left
    // to the GM: no Attack or Lost Hirelings shuts the Library and makes
    // dnd5e refuse the orders these tests issue.
    globalThis.__e2eUniform ??= CONFIG.Dice.randomUniform;
    CONFIG.Dice.randomUniform = () => 0.001;
    const config = game.settings.get("dnd5e", "bastionConfiguration");
    const plain = config.toObject?.() ?? config;
    if (!plain.enabled) await game.settings.set("dnd5e", "bastionConfiguration", { ...plain, enabled: true });
    const hero = await Actor.create({ name: "E2E Turns Hero", type: "character" });
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Turns Fighter", type: "class", system: { levels: 5 } }]);
    const [facility] = await hero.createEmbeddedDocuments("Item", [{
      name: "E2E Turns Library", type: "facility",
      system: { type: { value: "special", subtype: "library" }, order: "research", building: { built: true }, size: "roomy" },
    }]);
    return { heroId: hero.id, heroUuid: hero.uuid, facilityId: facility.id };`,
  );
  await waitFor(gm.page, `${STATE} return !!storage;`, ctx);
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `${CLEAN}
    if (globalThis.__e2eUniform) CONFIG.Dice.randomUniform = globalThis.__e2eUniform;`,
  );
  await confirmBack(gm.page);
  await gm.close();
});

const RESEARCH = `
  const f = game.actors.get(arg.heroId).items.get(arg.facilityId);
  const activity = f.system.activities.find((a) => a.type === "order" && a.order === "research");
  return !!(await activity.use({ costs: { days: 7, gold: 0 } }, { configure: false }, {}));
`;

/** Moves world time on, so the next advance is a new bastion turn. */
const NEXT_TURN = `
  await game.time.advance(7 * 86400);
  await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId));
`;

test("Maintain through the api rolls the bastion's event", async () => {
  // Act
  const outcome = await evaluate<string>(
    gm.page,
    `return game.modules.get("${M}").api.bastion.maintain(arg.heroUuid);`,
    ctx,
  );

  // Assert
  expect(outcome).toBe("maintained");
  await waitFor(
    gm.page,
    `${STATE}
    const card = game.messages.contents.findLast((m) => m.getFlag("${M}", "card") === "event");
    return record.mode === "maintain" && card?.getFlag("${M}", "actorUuid") === arg.heroUuid;`,
    ctx,
  );
});

test("orders are refused on a Maintain turn", async () => {
  expect(await evaluate<boolean>(gm.page, RESEARCH, ctx)).toBe(false);
});

test("a new turn starts undecided and takes orders again", async () => {
  // Act
  await evaluate(gm.page, NEXT_TURN, ctx);

  // Assert
  await waitFor(gm.page, `${STATE} return record.mode === "undecided";`, ctx);
  expect(await evaluate<boolean>(gm.page, RESEARCH, ctx)).toBe(true);
  await waitFor(gm.page, `${STATE} return record.mode === "orders";`, ctx);
});

test("an owner away from the bastion can't give orders", async () => {
  // Arrange: a new turn, with the owner away and no magic
  await evaluate(gm.page, NEXT_TURN, ctx);
  await evaluate(
    gm.page,
    `const f = game.actors.get(arg.heroId).items.get(arg.facilityId);
     await f.update({ "system.progress": { value: 0, max: null, order: "" } });
     await game.modules.get("${M}").api.bastion.setPresence(arg.heroUuid,
       { away: true, canCommunicate: false, outOfCommission: false });`,
    ctx,
  );

  // Act and assert
  expect(await evaluate<boolean>(gm.page, RESEARCH, ctx)).toBe(false);
});

test("the Bastion tab's button opens the Bastion window, whose Maintain button works", async () => {
  // Arrange: back home, on a fresh turn
  await evaluate(
    gm.page,
    `await game.modules.get("${M}").api.bastion.setPresence(arg.heroUuid,
       { away: false, canCommunicate: false, outOfCommission: false });
     ${NEXT_TURN}
     await game.actors.get(arg.heroId).sheet.render({ force: true });`,
    ctx,
  );
  const opener = ".immersive-bastions-sheet [data-ib-open-bastion]";
  await expect(gm.page.locator(opener).first()).toBeAttached({
    timeout: 15_000,
  });

  // Act: the sheet's Bastion tab needn't be the one shown
  await evaluate(gm.page, `document.querySelector("${opener}")?.click();`);
  const bastion = gm.page.locator(`#${M}-bastion-${ctx.heroId}`);
  await bastion.locator("[data-ib-turn='maintain']").click();
  // It can't be taken back with the setting off, so it asks first.
  await gm.page
    .locator("dialog.application")
    .filter({ hasText: "Maintain this bastion turn?" })
    .locator("button[data-action='yes']")
    .click();

  // Assert
  await waitFor(gm.page, `${STATE} return record.mode === "maintain";`, ctx);
  await expect(
    bastion.locator('[role="tab"][aria-selected="true"]'),
  ).toHaveAttribute("data-ib-tab", "overview");
  expect(gm.errors).toEqual([]);
});
