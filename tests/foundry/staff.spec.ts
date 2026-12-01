// Staff end to end in this project's Foundry world, as the GM: new
// facilities get hirelings, and a Barrack's recruit order brings
// defenders. Everything is named "E2E Staff" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
let gm: Visitor;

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

// Only this spec's heroes and the module's actors for them: the shared
// world holds the owner's own characters and their staff.
const CLEAN = `
  const heroes = new Set(game.actors.filter((a) => a.name.startsWith("E2E Staff")).map((a) => a.uuid));
  for (const a of game.actors.filter((a) => a.name.includes("E2E Staff") || heroes.has(a.getFlag("${M}", "ownerUuid"))))
    if (game.actors.has(a.id)) await a.delete();
`;

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  await evaluate(gm.page, CLEAN);
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await gm.close();
});

test("a new Smithy gets its hirelings, and a Barrack's recruit order its defenders", async () => {
  // Arrange: a character with a Smithy (2 hireling slots) and a Barrack
  const ids = await evaluate<{
    heroId: string;
    smithyId: string;
    barrackId: string;
  }>(
    gm.page,
    `const hero = await Actor.create({ name: "E2E Staff Hero", type: "character" });
     // Foundry may return created items in any order: found by name below.
     await hero.createEmbeddedDocuments("Item", [
       { name: "E2E Staff Smithy", type: "facility", system: { type: { value: "special", subtype: "smithy" }, order: "craft", building: { built: true }, hirelings: { max: 2 } } },
       { name: "E2E Staff Barrack", type: "facility", system: { type: { value: "special", subtype: "barrack" }, order: "recruit", building: { built: true }, hirelings: { max: 1 }, defenders: { max: 12 } } },
     ]);
     const smithy = hero.items.getName("E2E Staff Smithy");
     const barrack = hero.items.getName("E2E Staff Barrack");
     return { heroId: hero.id, smithyId: smithy.id, barrackId: barrack.id };`,
  );

  // Assert: hired on creation
  await waitFor(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     return hero.items.get(arg.smithyId).system.hirelings.value.length === 2
       && hero.items.get(arg.barrackId).system.hirelings.value.length === 1;`,
    ids,
  );

  // Act: a recruit order finishes
  await evaluate(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     await hero.items.get(arg.barrackId).update({ "system.progress": { value: 0, max: 7, order: "recruit" } });
     await dnd5e.bastion.advanceAllFacilities(hero, { duration: 7 });`,
    ids,
  );

  // Assert: four defenders, all the one shared defender actor
  await waitFor(
    gm.page,
    `const value = game.actors.get(arg.heroId).items.get(arg.barrackId).system.defenders.value;
     return value.length === 4 && new Set(value).size === 1;`,
    ids,
  );
  expect(gm.errors).toEqual([]);
});

test("deleting a facility keeps its goods and releases its hirelings", async () => {
  // Arrange: a Smithy with hirelings and a sword in its storage
  const ids = await evaluate<{
    heroId: string;
    smithyId: string;
    hirelings: string[];
  }>(
    gm.page,
    `const hero = await Actor.create({ name: "E2E Staff Keeper", type: "character" });
     const [smithy] = await hero.createEmbeddedDocuments("Item", [
       { name: "E2E Staff Forge", type: "facility", system: { type: { value: "special", subtype: "smithy" }, order: "craft", building: { built: true }, hirelings: { max: 2 } } },
     ]);
     for (let i = 0; i < 30 && smithy.system.hirelings.value.length < 2; i++) await new Promise((r) => setTimeout(r, 200));
     const storage = game.actors.get(hero.getFlag("${M}", "bastionActor"));
     const room = storage.items.find((i) => i.type === "container" && i.getFlag("${M}", "facilityUuid") === smithy.uuid);
     await storage.createEmbeddedDocuments("Item", [{ name: "E2E Staff Sword", type: "weapon", system: { container: room.id } }]);
     return { heroId: hero.id, smithyId: smithy.id, hirelings: [...smithy.system.hirelings.value] };`,
  );
  expect(ids.hirelings).toHaveLength(2);

  // Act
  await evaluate(
    gm.page,
    `await game.actors.get(arg.heroId).items.get(arg.smithyId).delete();`,
    ids,
  );

  // Assert
  await waitFor(
    gm.page,
    `const hero = game.actors.get(arg.heroId);
     const storage = game.actors.get(hero.getFlag("${M}", "bastionActor"));
     const sword = storage.items.find((i) => i.name === "E2E Staff Sword");
     const general = storage.items.find((i) => i.getFlag("${M}", "general"));
     const gone = arg.hirelings.every((uuid) => !fromUuidSync(uuid));
     return sword?.system.container === general?.id && gone;`,
    ids,
  );
});
