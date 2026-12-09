// The roster end to end: the owning player opens it from the Bastion
// tab (where it replaces dnd5e's defender list), swaps two hirelings,
// dismisses one (the GM's client deletes the actor) and drags another
// into the freed room. Then the free places (docs/PLAN-PLAY-FIXES.md
// 11): Hire, a hireling with no facility put back from its list, an NPC
// of the player's added from Add an NPC (and kept when dismissed), and
// a compendium NPC dropped on a facility. Everything is named "E2E
// Roster" or is the hero's, and is deleted afterwards with its folder.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";

interface Ctx {
  heroId: string;
  smithyId: string;
  gardenId: string;
  libraryId: string;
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
    .poll(() => evaluate<boolean>(page, script, arg), { timeout: 15_000 })
    .toBe(true);
}

const CLEAN = `
  for (const hero of game.actors.filter((a) => a.type === "character" && a.name.startsWith("E2E Roster"))) {
    // Staff first: deleting the bastion makes the GM's client delete them.
    const bastionId = hero.getFlag("${M}", "bastionActor");
    const mine = game.actors.filter((a) => a.getFlag("${M}", "ownerUuid") === hero.uuid);
    for (const a of mine) if (a.id !== bastionId && game.actors.has(a.id)) await a.delete();
    if (game.actors.has(bastionId)) await game.actors.get(bastionId).delete();
    for (const f of game.folders.filter((f) => f.getFlag("${M}", "folderOf") === hero.uuid)) await f.delete();
  }
  for (const a of game.actors.filter((a) => a.name.includes("E2E Roster"))) await a.delete();
`;

/** The hirelings of each room, by room id. */
const SLOTS = `
  const hero = game.actors.get(arg.heroId);
  const slots = (id) => [...hero.items.get(id).system.hirelings.value];
`;

/** The roster: the Staff tab of the hero's Bastion window. */
const windowOf = (page: Page) =>
  page.locator(`#${M}-bastion-${ctx.heroId} [data-ib-panel="staff"]`);

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({
      name: "E2E Roster Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 },
    });
    // dnd5e shows the Bastion tab from level 5.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Roster Fighter", type: "class", system: { levels: 9 } }]);
    const room = (name, subtype, max) => ({
      name, type: "facility",
      system: { type: { value: "special", subtype }, building: { built: true }, hirelings: { max } },
    });
    // Foundry may return created items in any order: found by name below.
    await hero.createEmbeddedDocuments("Item", [
      room("E2E Roster Smithy", "smithy", 1),
      room("E2E Roster Garden", "garden", 2),
      room("E2E Roster Library", "library", 1),
    ]);
    return {
      heroId: hero.id,
      smithyId: hero.items.getName("E2E Roster Smithy").id,
      gardenId: hero.items.getName("E2E Roster Garden").id,
      libraryId: hero.items.getName("E2E Roster Library").id,
    };`,
  );
  // Auto-staffing fills every room.
  await waitFor(
    gm.page,
    `${SLOTS}
    return slots(arg.smithyId).length === 1 && slots(arg.gardenId).length === 2
      && slots(arg.libraryId).length === 1;`,
    ctx,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("the owner opens the Staff tab from the sheet's Open bastion and swaps two hirelings", async () => {
  // Arrange
  const before = await evaluate<{ smithy: string[]; garden: string[] }>(
    gm.page,
    `${SLOTS} return { smithy: slots(arg.smithyId), garden: slots(arg.gardenId) };`,
    ctx,
  );
  await evaluate(
    player.page,
    `const sheet = game.actors.get(arg.heroId).sheet;
     await sheet.render({ force: true });
     sheet.changeTab("bastion", "primary");`,
    ctx,
  );
  const button = player.page.locator(
    ".immersive-bastions-sheet [data-ib-open-bastion]",
  );
  await expect(button).toBeVisible({ timeout: 15_000 });
  await expect(
    player.page.locator(".tab[data-tab='bastion'] section.roster"),
  ).toBeHidden();

  // Act: open, then swap the Smithy's hireling with the Garden's first
  await button.click();
  await player.page
    .locator(`#${M}-bastion-${ctx.heroId} [data-ib-tab="staff"]`)
    .click();
  const roster = windowOf(player.page);
  await expect(roster).toContainText("E2E Roster Garden", { timeout: 15_000 });
  await roster
    .locator(`select[data-ib-move="${ctx.smithyId}:0"]`)
    .selectOption(`swap:${ctx.gardenId}:0`);

  // Assert
  await waitFor(
    gm.page,
    `${SLOTS}
    const smithy = slots(arg.smithyId), garden = slots(arg.gardenId);
    return smithy[0] === arg.garden[0] && garden[0] === arg.smithy[0] && garden[1] === arg.garden[1];`,
    { ...ctx, ...before },
  );
  expect(player.errors).toEqual([]);
});

test("the owner dismisses a hireling, and the GM's client deletes the actor", async () => {
  // Arrange
  const [dismissed] = await evaluate<string[]>(
    gm.page,
    `${SLOTS} return slots(arg.libraryId);`,
    ctx,
  );
  const roster = windowOf(player.page);

  // Act
  await roster
    .locator(`[data-ib-dismiss="${ctx.libraryId}:hirelings:0"]`)
    .click();
  await player.page
    .locator("dialog.application button[data-action='yes']")
    .click();

  // Assert
  await waitFor(
    gm.page,
    `${SLOTS} return slots(arg.libraryId).length === 0 && !fromUuidSync(arg.dismissed);`,
    { ...ctx, dismissed },
  );
  expect(player.errors).toEqual([]);
});

test("the owner drags a hireling into the room with space", async () => {
  // Arrange
  const [moved] = await evaluate<string[]>(
    gm.page,
    `${SLOTS} return slots(arg.smithyId);`,
    ctx,
  );
  const roster = windowOf(player.page);
  const row = roster.locator(`[data-ib-entry="${ctx.smithyId}:0"]`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  // The roster redraws at most once a second after a change, such as the
  // last test's dismissal; a redraw in the middle of a drag drops it.
  await player.page.waitForTimeout(1_200);

  // Act
  // Held by the portrait: the row's middle is its "Move to" list.
  await row.dragTo(roster.locator(`[data-ib-room="${ctx.libraryId}"]`), {
    sourcePosition: { x: 12, y: 12 },
  });

  // Assert
  await waitFor(
    gm.page,
    `${SLOTS} return slots(arg.libraryId)[0] === arg.moved && slots(arg.smithyId).length === 0;`,
    { ...ctx, moved },
  );
  expect(player.errors).toEqual([]);
});

test("the owner hires for a free place, and the hireling is filed in the hero's folder", async () => {
  // Arrange: the last test left the Smithy's place free
  const roster = windowOf(player.page);
  const hire = roster.locator(`[data-ib-hire="${ctx.smithyId}"]`);
  await expect(hire).toBeVisible({ timeout: 15_000 });

  // Act
  await hire.click();

  // Assert
  await waitFor(
    gm.page,
    `${SLOTS}
    const [uuid] = slots(arg.smithyId);
    const hired = uuid && fromUuidSync(uuid);
    return !!hired && hired.name.includes("E2E Roster Smithy")
      && hired.folder?.getFlag("${M}", "folderOf") === hero.uuid;`,
    ctx,
  );
  expect(player.errors).toEqual([]);
});

test("a hireling with no facility goes back into one from its Move to list", async () => {
  // Arrange: the GM empties the Library, so its hireling has no facility
  const [loose] = await evaluate<string[]>(
    gm.page,
    `${SLOTS}
    const before = slots(arg.libraryId);
    await hero.items.get(arg.libraryId).update({ "system.hirelings.value": [] });
    return before;`,
    ctx,
  );
  const list = windowOf(player.page).locator('select[data-ib-place="0"]');
  await expect(list).toBeVisible({ timeout: 15_000 });

  // Act
  await list.selectOption(ctx.libraryId);

  // Assert
  await waitFor(
    gm.page,
    `${SLOTS} return slots(arg.libraryId)[0] === arg.loose;`,
    { ...ctx, loose },
  );
  expect(player.errors).toEqual([]);
});

test("the owner adds an NPC of their own from Add an NPC, and dismissing it keeps the actor", async () => {
  // Arrange: the player's own NPC, and a third place in the Garden
  const cookId = await evaluate<string>(
    gm.page,
    `const playerId = game.users.getName("Player1").id;
    const cook = await Actor.create({
      name: "E2E Roster Cook", type: "npc",
      ownership: { default: 0, [playerId]: 3 },
    });
    await game.actors.get(arg.heroId).items.get(arg.gardenId)
      .update({ "system.hirelings.max": 3 });
    return cook.id;`,
    ctx,
  );
  const roster = windowOf(player.page);
  const add = roster.locator(`[data-ib-add="${ctx.gardenId}"]`);
  await expect(add).toBeVisible({ timeout: 15_000 });

  // Act: pick the cook, then dismiss it again
  await add.click();
  await player.page
    .locator("dialog.application select[name='actor']")
    .selectOption({ label: "E2E Roster Cook" });
  await player.page
    .locator("dialog.application button[data-action='ok']")
    .click();
  await waitFor(
    gm.page,
    `${SLOTS} return slots(arg.gardenId)[2] === "Actor." + arg.cookId;`,
    { ...ctx, cookId },
  );
  await roster
    .locator(`[data-ib-dismiss="${ctx.gardenId}:hirelings:2"]`)
    .click();
  await player.page
    .locator("dialog.application button[data-action='yes']")
    .click();

  // Assert: out of the Garden, but still there, without the module's flags
  await waitFor(
    gm.page,
    `${SLOTS}
    const cook = game.actors.get(arg.cookId);
    return slots(arg.gardenId).length === 2 && !!cook && !cook.flags["${M}"];`,
    { ...ctx, cookId },
  );
  expect(player.errors).toEqual([]);
});

test("an NPC dropped from a compendium is copied in as the hero's hireling", async () => {
  // Arrange: the Garden's third place is free again
  const guard = await evaluate<string>(
    player.page,
    `const pack = game.packs.get("dnd5e.actors24");
    await pack.getIndex();
    return pack.index.getName("Guard").uuid;`,
  );
  const room = windowOf(player.page).locator(
    `[data-ib-room="${ctx.gardenId}"]`,
  );
  // The tab redraws at most once a second: the drop checks what it shows.
  await expect(
    windowOf(player.page).locator(`[data-ib-hire="${ctx.gardenId}"]`),
  ).toBeVisible({ timeout: 15_000 });

  // Act: Foundry's drag data, as the Compendium window sends it
  await room.evaluate((el, uuid) => {
    const data = new DataTransfer();
    data.setData("text/plain", JSON.stringify({ type: "Actor", uuid }));
    el.dispatchEvent(
      new DragEvent("drop", {
        dataTransfer: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, guard);

  // Assert
  await waitFor(
    gm.page,
    `${SLOTS}
    const copy = fromUuidSync(slots(arg.gardenId)[2] ?? "");
    return !!copy && copy.name === "Guard" && !copy.pack
      && copy.getFlag("${M}", "ownerUuid") === hero.uuid
      && copy.folder?.getFlag("${M}", "folderOf") === hero.uuid;`,
    ctx,
  );
  expect(player.errors).toEqual([]);
});

test("the GM hires for every free place of a facility at one press", async () => {
  // Arrange: the Library gets two more places; the GM opens the Staff tab
  await evaluate(
    gm.page,
    `await game.actors.get(arg.heroId).items.get(arg.libraryId)
      .update({ "system.hirelings.max": 3 });
    await game.modules.get("${M}").api.bastion.open(game.actors.get(arg.heroId).uuid, "staff");`,
    ctx,
  );
  const button = windowOf(gm.page).locator(
    `[data-ib-staff="${ctx.libraryId}"]`,
  );
  await expect(button).toBeVisible({ timeout: 15_000 });

  // Act
  await button.click();

  // Assert
  await waitFor(
    gm.page,
    `${SLOTS} return slots(arg.libraryId).length === 3;`,
    ctx,
  );
  expect(gm.errors).toEqual([]);
});
