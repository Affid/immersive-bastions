// Recruit orders that bring someone in, end to end: the owning player
// recruits a creature for the Menagerie through dnd5e's own Compendium
// Browser, pays for it, and it joins when the order completes; a War Room
// starts with two lieutenants and musters soldiers into one army.
// Everything is named "E2E Recruit" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const BEAR = "Compendium.dnd5e.actors24.Actor.mmBrownBear00000";

interface Ctx {
  heroId: string;
  menagerieId: string;
  warRoomId: string;
}

let gm: Visitor;
let player: Visitor;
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
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 20_000 })
    .toBe(true);
}

const CLEAN = `{
  const old = game.actors.getName("E2E Recruit Hero");
  for (const a of game.actors.filter((a) => a.name.includes("E2E Recruit") || (old && a.getFlag("${M}", "ownerUuid") === old.uuid))) await a.delete();
}`;

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({
      name: "E2E Recruit Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 },
      system: { currency: { gp: 1500 } },
    });
    // dnd5e shows the Bastion tab from level 5; the War Room needs 17.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Recruit Fighter", type: "class", system: { levels: 17 } }]);
    const fromDmg = async (id, name) => {
      const item = (await fromUuid(\`Compendium.dnd-dungeon-masters-guide.bastions.Item.\${id}\`)).toObject();
      return { ...item, name, system: { ...item.system, building: { built: true } } };
    };
    // Foundry may return created items in any order: found by name below.
    await hero.createEmbeddedDocuments("Item", [
      await fromDmg("dmgMenagerie0000", "E2E Recruit Menagerie"),
      await fromDmg("dmgWarRoom000000", "E2E Recruit War Room"),
    ]);
    return {
      heroId: hero.id,
      menagerieId: hero.items.getName("E2E Recruit Menagerie").id,
      warRoomId: hero.items.getName("E2E Recruit War Room").id,
    };`,
  );
  // The bastion actor exists, and the Menagerie has its sixteen slots.
  await waitFor(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     return !!hero.getFlag("${M}", "bastionActor")
       && hero.items.get(arg.menagerieId).system.defenders.max === 16;`,
    ctx,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("the owner picks a creature in dnd5e's browser, pays, and it joins at completion", async () => {
  // Act: the recruit order opens dnd5e's Compendium Browser
  await evaluate(
    player.page,
    `const facility = game.actors.get(arg.heroId).items.get(arg.menagerieId);
     facility.system.activities.find((a) => a.type === "order" && a.order === "recruit").use();`,
    ctx,
  );
  const browser = player.page.locator(".compendium-browser").last();
  await expect(browser).toBeVisible({ timeout: 20_000 });
  await browser.locator("search input[name='name']").fill("Brown Bear");
  const bear = browser.locator(`li.item[data-uuid="${BEAR}"]`);
  await expect(bear).toBeVisible({ timeout: 20_000 });
  await bear.locator("dnd5e-checkbox[name='selected']").click();
  await browser.locator("button[type='submit']").click();

  // Act: the module's confirmation, with the price by challenge rating
  const confirm = player.page.locator("dialog.application").last();
  await expect(confirm).toContainText("1000 gp", { timeout: 20_000 });
  await confirm.locator("button[data-action='yes']").click();

  // Assert: issued and paid from the owner's coins
  await waitFor(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     const p = hero.items.get(arg.menagerieId).system.progress;
     return p.order === "recruit" && p.max === 7 && hero.system.currency.gp === 500;`,
    ctx,
  );

  // Act: the turn passes
  await evaluate(
    gm.page,
    `await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId), { duration: 7 });`,
    ctx,
  );

  // Assert: a Brown Bear of the owner's lives in the Menagerie
  await waitFor(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     const [uuid] = hero.items.get(arg.menagerieId).system.defenders.value;
     const bear = uuid ? fromUuidSync(uuid) : null;
     return bear?.name === "Brown Bear" && bear.getFlag("${M}", "role") === "creature"
       && bear.testUserPermission(game.users.getName("Player1"), "OWNER");`,
    ctx,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("a War Room starts with two lieutenants and musters soldiers into one army", async () => {
  // Assert: auto-staffing gave two lieutenants, copies of the Warrior Veteran
  await waitFor(
    gm.page,
    `const value = game.actors.get(arg.heroId).items.get(arg.warRoomId).system.hirelings.value;
     return value.length === 2 && value.every((uuid) => fromUuidSync(uuid)?.getFlag("${M}", "role") === "lieutenant");`,
    ctx,
  );

  // Act: the owner musters 150 soldiers on foot
  await evaluate(
    player.page,
    `const facility = game.actors.get(arg.heroId).items.get(arg.warRoomId);
     facility.system.activities.find((a) => a.type === "order" && a.order === "recruit").use();`,
    ctx,
  );
  const ask = player.page.locator("dialog.application").last();
  await expect(ask).toContainText("up to 200 on foot", { timeout: 20_000 });
  await ask.locator("input[name='count']").fill("150");
  await ask.locator("button[data-action='soldiers']").click();
  await waitFor(
    gm.page,
    `const p = game.actors.get(arg.heroId).items.get(arg.warRoomId).system.progress;
     return p.order === "recruit" && p.max === 7;`,
    ctx,
  );

  // Act: the turn passes
  await evaluate(
    gm.page,
    `await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId), { duration: 7 });`,
    ctx,
  );

  // Assert: one army actor, the headcount on the War Room
  await waitFor(
    gm.page,
    `const facility = game.actors.get(arg.heroId).items.get(arg.warRoomId);
     const army = facility.getFlag("${M}", "army");
     const actor = army ? game.actors.get(army.actorId) : null;
     return army?.guards === 150 && army.horses === 0 && actor?.getFlag("${M}", "role") === "army";`,
    ctx,
  );

  // Assert: the owner's roster shows it with its upkeep
  expect(
    await evaluate<boolean>(
      player.page,
      `return game.modules.get("${M}").api.bastion.roster(arg.heroId ? game.actors.get(arg.heroId).uuid : "");`,
      ctx,
    ),
  ).toBe(true);
  await expect(
    player.page.locator(`#${M}-bastion-${ctx.heroId} [data-ib-panel="staff"]`),
  ).toContainText("150 guards and 0 horses, 150 gp a day", { timeout: 20_000 });
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("the army's food comes from the purse, and the GM disbands it when it runs short", async () => {
  // Arrange: 150 guards eat 150 gp a day; the purse holds 200
  const ids = await evaluate<{ bastionId: string; armyId: string }>(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     const bastion = game.actors.get(hero.getFlag("${M}", "bastionActor"));
     await bastion.update({ "system.currency.gp": 200 });
     await hero.update({ "system.currency.gp": 0 });
     const army = hero.items.get(arg.warRoomId).getFlag("${M}", "army");
     return { bastionId: bastion.id, armyId: army.actorId };`,
    ctx,
  );
  const upkeep = `
    const bastion = game.actors.get(arg.bastionId);
    const entries = Object.values(bastion.getFlag("${M}", "ledger") ?? {}).filter((e) => e.source === "upkeep");
  `;
  // Not a turn's end: a real Bastion Event could shut a room. The clock
  // moves first: an advance at the same moment as the last is a repeat.
  const day = `await game.time.advance(3600);
    await dnd5e.bastion.advanceAllFacilities(game.actors.get(arg.heroId), { duration: 1, turn: false, summary: false });`;

  // Act: one day passes
  await evaluate(gm.page, day, ctx);

  // Assert: paid from the purse
  await waitFor(
    gm.page,
    `${upkeep} return bastion.system.currency.gp === 50
       && entries.length === 1 && entries[0].amountGp === 150 && entries[0].status === "paid";`,
    { ...ctx, ...ids },
  );

  // Act: another day, with 50 gp left: 100 gp short
  await evaluate(gm.page, day, ctx);
  await waitFor(
    gm.page,
    `${upkeep} return entries.some((e) => e.amountGp === 100 && e.status === "awaiting");`,
    { ...ctx, ...ids },
  );
  const clicked = await evaluate<boolean>(
    gm.page,
    `const card = game.messages.contents.findLast((m) => m.getFlag("${M}", "card") === "upkeep");
     const button = document.querySelector(\`#chat [data-message-id="\${card?.id}"] [data-ib-action="disband"]\`);
     button?.click();
     return !!button;`,
  );

  // Assert: the army is gone, what it was owed waived
  expect(clicked).toBe(true);
  await waitFor(
    gm.page,
    `${upkeep}
     const facility = game.actors.get(arg.heroId).items.get(arg.warRoomId);
     return !facility.getFlag("${M}", "army") && !game.actors.get(arg.armyId)
       && entries.some((e) => e.amountGp === 100 && e.status === "waived");`,
    { ...ctx, ...ids },
  );
  expect(gm.errors).toEqual([]);
});
