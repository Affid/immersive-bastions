// Queueing a Menagerie's and a War Room's recruits in the week plan, end
// to end: the owning player queues a creature through dnd5e's Compendium
// Browser, then a lieutenant and the soldiers it helps muster through the
// troop dialog; a 2-week run brings them all in. A queued recruit that
// can't be had any more stops the run, and the GM skips it.
// "Confirm event effects" is off and the dice are low while this spec
// runs: its turns test the recruits, not events. Everything is named "E2E Queue" and deleted
// afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, searchBrowser, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const BEAR = "Compendium.dnd5e.actors24.Actor.mmBrownBear00000";
const PLAN = ".immersive-bastions-plan";
const RUN = `#${M}-run`;

interface Ctx {
  heroId: string;
  heroUuid: string;
  menagerieId: string;
  warRoomId: string;
  /** The rooms' recruit activities, whose Queue buttons these are. */
  menagerieRecruit: string;
  warRoomRecruit: string;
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
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 30_000 })
    .toBe(true);
}

const CLEAN = `{
  for (const id of ["${M}-run", "${M}-console"]) await foundry.applications.instances.get(id)?.close();
  const old = game.actors.getName("E2E Queue Hero");
  for (const a of game.actors.filter((a) => a.name.includes("E2E Queue") || (old && a.getFlag("${M}", "ownerUuid") === old.uuid))) await a.delete();
}`;

/** The hero, its rooms and its week plan. */
const STATE = `
  const hero = game.actors.get(arg.heroId);
  const storage = game.actors.get(hero.getFlag("${M}", "bastionActor") ?? "");
  const menagerie = hero.items.get(arg.menagerieId);
  const warRoom = hero.items.get(arg.warRoomId);
  const plan = hero.getFlag("${M}", "weekPlan") ?? {};
`;

/** "Confirm event effects" as it was before this spec. */
let confirm: unknown;

/** Opens the console, then "Play through weeks", and plays `weeks`. */
async function play(weeks: number): Promise<void> {
  await evaluate(gm.page, `game.modules.get("${M}").api.bastion.console();`);
  await gm.page.locator(`[data-ib-console='run']`).click();
  const weeksField = gm.page.locator(`${RUN} [name='weeks']`);
  await expect(weeksField).toBeVisible({ timeout: 15_000 });
  await weeksField.fill(String(weeks));
  await weeksField.dispatchEvent("change");
  await gm.page
    .locator(`${RUN} [data-ib-run='play']`)
    .filter({ hasText: `Play ${String(weeks)} week` })
    .click();
}

/** The Queue button of a room's recruit, on the player's Rooms tab. */
const queueButton = (roomId: string, activityId: string) =>
  player.page.locator(
    `${PLAN} button[data-ib-plan-queue="${activityId}"][data-ib-plan-room="${roomId}"]`,
  );

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  confirm = await evaluate(
    gm.page,
    `const was = game.settings.get("${M}", "confirmEvents");
    await game.settings.set("${M}", "confirmEvents", false);
    return was;`,
  );
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    // Low dice: a week that ends in Maintain rolls "All is well".
    globalThis.__e2eUniform ??= CONFIG.Dice.randomUniform;
    CONFIG.Dice.randomUniform = () => 0.001;
    const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({
      name: "E2E Queue Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 },
      system: { currency: { gp: 2000 } },
    });
    // The War Room needs level 17.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Queue Fighter", type: "class", system: { levels: 17 } }]);
    const fromDmg = async (id, name) => {
      const item = (await fromUuid(\`Compendium.dnd-dungeon-masters-guide.bastions.Item.\${id}\`)).toObject();
      return { ...item, name, system: { ...item.system, building: { built: true } } };
    };
    await hero.createEmbeddedDocuments("Item", [
      await fromDmg("dmgMenagerie0000", "E2E Queue Menagerie"),
      await fromDmg("dmgWarRoom000000", "E2E Queue War Room"),
    ]);
    const menagerie = hero.items.getName("E2E Queue Menagerie");
    const warRoom = hero.items.getName("E2E Queue War Room");
    const recruitOf = (f) => f.system.activities.find((a) => a.type === "order" && a.order === "recruit").id;
    return {
      heroId: hero.id, heroUuid: hero.uuid,
      menagerieId: menagerie.id, warRoomId: warRoom.id,
      menagerieRecruit: recruitOf(menagerie), warRoomRecruit: recruitOf(warRoom),
    };`,
  );
  // The bastion actor exists, the Menagerie has its sixteen slots and the
  // War Room its two lieutenants.
  await waitFor(
    gm.page,
    `${STATE}
     return !!storage && menagerie.system.defenders.max === 16
       && warRoom.system.hirelings.value.length === 2;`,
    ctx,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(
    gm.page,
    `${CLEAN}
    if (globalThis.__e2eUniform) CONFIG.Dice.randomUniform = globalThis.__e2eUniform;`,
  );
  await evaluate(
    gm.page,
    `await game.settings.set("${M}", "confirmEvents", arg);`,
    confirm,
  );
  await player.close();
  await gm.close();
});

/** The player queues a Brown Bear: dnd5e's browser, then the confirmation. */
async function queueBear(): Promise<void> {
  await queueButton(ctx.menagerieId, ctx.menagerieRecruit).click();
  const browser = player.page.locator(".compendium-browser").last();
  await expect(browser).toBeVisible({ timeout: 20_000 });
  await searchBrowser(browser, "Brown Bear");
  const bear = browser.locator(`li.item[data-uuid="${BEAR}"]`);
  await expect(bear).toBeVisible({ timeout: 20_000 });
  await bear.locator("dnd5e-checkbox[name='selected']").click();
  await browser.locator("button[type='submit']").click();
  const confirmBear = player.page
    .locator("dialog.application")
    .filter({ hasText: "Queue a creature" });
  await expect(confirmBear).toContainText("1000 gp", { timeout: 20_000 });
  await confirmBear.locator("button[data-action='yes']").click();
}

/** The player queues troops in the War Room's dialog, which offers `upTo`. */
async function queueTroops(
  upTo: string,
  action: string,
  count?: number,
): Promise<void> {
  await queueButton(ctx.warRoomId, ctx.warRoomRecruit).click();
  const ask = player.page
    .locator("dialog.application")
    .filter({ hasText: "Queue for the War Room" });
  await expect(ask).toContainText(upTo, { timeout: 20_000 });
  if (count) await ask.locator("input[name='count']").fill(String(count));
  await ask.locator(`button[data-action='${action}']`).click();
  await expect(ask).toHaveCount(0, { timeout: 20_000 });
}

test("the owner queues a creature, a lieutenant and soldiers; a 2-week run brings them in", async () => {
  // Arrange: the player's Bastion window on its Rooms tab
  await evaluate(
    player.page,
    `game.modules.get("${M}").api.bastion.open(arg.heroUuid, "rooms");`,
    ctx,
  );

  // Act: a bear, a lieutenant, then soldiers counting the lieutenant ahead
  await queueBear();
  await queueTroops("up to 200 on foot", "lieutenant");
  await queueTroops("up to 300 on foot", "soldiers", 300);

  // Assert: saved in the plan with their choices, and nothing issued
  await waitFor(
    gm.page,
    `${STATE}
    const labels = (id) => (plan[id]?.queue ?? []).map((o) => o.label).join("|");
    return labels(arg.menagerieId) === "Recruit: Brown Bear"
      && labels(arg.warRoomId) === "Recruit: a lieutenant|Recruit: 300 soldiers"
      && plan[arg.menagerieId].queue[0].recruit.sourceUuid === "${BEAR}"
      && plan[arg.menagerieId].queue[0].config.costs.gold === 1000
      && !menagerie.system.progress.max && !warRoom.system.progress.max;`,
    ctx,
  );
  await expect(player.page.locator(PLAN).first()).toContainText(
    "Recruit: 300 soldiers",
  );

  // Act: the GM plays two weeks
  await play(2);

  // Assert: the bear, the third lieutenant and the army have come
  await expect(gm.page.locator(RUN)).toContainText("Done: 2 week(s) played", {
    timeout: 90_000,
  });
  await waitFor(
    gm.page,
    `${STATE}
    const [uuid] = menagerie.system.defenders.value;
    const creature = uuid ? fromUuidSync(uuid) : null;
    const army = warRoom.getFlag("${M}", "army");
    const paid = Object.values(storage.getFlag("${M}", "ledger") ?? {}).some(
      (e) => e.facilityId === arg.menagerieId && e.amountGp === 1000 && e.status === "paid");
    return creature?.name === "Brown Bear" && creature.getFlag("${M}", "role") === "creature"
      && warRoom.system.hirelings.value.length === 3
      && army?.guards === 300 && army.horses === 0 && paid
      && !(plan[arg.menagerieId]?.queue.length) && !(plan[arg.warRoomId]?.queue.length);`,
    ctx,
  );
  expect(player.errors).toEqual([]);
  expect(gm.errors).toEqual([]);
});

test("a queued recruit that can't be had stops the run, and the GM skips it", async () => {
  // Arrange: soldiers queued, though the War Room has an army now
  await evaluate(
    gm.page,
    `${STATE}
    await hero.setFlag("${M}", "weekPlan." + arg.warRoomId, {
      queue: [{ id: "q1", activityId: arg.warRoomRecruit, order: "recruit",
        config: { costs: { days: 7, gold: 0 } }, label: "Recruit: 100 soldiers",
        recruit: { kind: "soldiers", count: 100, mounted: false } }],
      repeat: [],
    });`,
    ctx,
  );

  // Act
  await play(1);
  const dialog = gm.page
    .locator(".application.dialog")
    .filter({ hasText: "The run stopped" });
  await expect(dialog).toContainText("couldn't issue Recruit: 100 soldiers", {
    timeout: 30_000,
  });
  await expect(gm.page.locator("#notifications")).toContainText(
    "has an army already",
  );
  await dialog.locator("button[data-action='skip']").click();

  // Assert: the week played, the order kept, the army as it was
  await expect(gm.page.locator(RUN)).toContainText("Done: 1 week(s) played", {
    timeout: 60_000,
  });
  const left = await evaluate<{ queued: number; guards: number }>(
    gm.page,
    `${STATE}
    return { queued: plan[arg.warRoomId]?.queue.length ?? 0,
      guards: warRoom.getFlag("${M}", "army")?.guards ?? 0 };`,
    ctx,
  );
  expect(left).toEqual({ queued: 1, guards: 300 });
  expect(gm.errors).toEqual([]);
});
