// The layout guard (docs/PLAN-LAYOUT.md, step 11): the Bastion window's
// tabs and the Turn Console, 420 and 640 px wide, in the light and the
// dark theme, show no "?" alone on its line, no button alone on a
// wrapped line of its group (a group stacked one per line, such as the
// Ledger's Pay over Waive, is meant), and nothing wider than its box.
// The GM's character has nine facilities, one with a long name, as the
// GM sees them. Everything is named "E2E Layout" and deleted, and the
// theme is put back.
import { expect, test, type Page } from "@playwright/test";
import {
  collectGroups,
  collectHelps,
  collectSpills,
  installEdgeHelpers,
  installLayoutHelpers,
} from "./layout-facts.ts";
import { layoutProblems } from "./layout-rules.ts";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const WIDTHS = [420, 640] as const;
const THEMES = ["light", "dark"] as const;
const TABS = [
  "overview",
  "facilities",
  "storage",
  "plan",
  "staff",
  "ledger",
  "history",
  "guide",
] as const;
/** The DMG module's rooms the character gets, one renamed long. */
const ROOMS = [
  "Garden",
  "Library",
  "Smithy",
  "Barrack",
  "Storehouse",
  "Workshop",
  "Pub",
  "Training Area",
  "Bedroom",
];
const LONG_NAME =
  "E2E Layout Grand Subterranean Alchemical Workshop of Wonders";
/** Time for a redraw after a click or a new width. */
const SETTLE_MS = 300;

let gm: Visitor;
let heroId = "";
let heroUuid = "";
let savedScheme: unknown;

async function evaluate<T>(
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

/** The hero, the module's actors for it and its folder. */
const CLEAN = `
  for (const hero of game.actors.filter((a) => a.type === "character" && a.name.startsWith("E2E Layout"))) {
    // Staff first: deleting the bastion makes the GM's client delete them.
    const bastionId = hero.getFlag("${M}", "bastionActor");
    const mine = game.actors.filter((a) => a.getFlag("${M}", "ownerUuid") === hero.uuid);
    for (const a of mine) if (a.id !== bastionId && game.actors.has(a.id)) await a.delete();
    if (game.actors.has(bastionId)) await game.actors.get(bastionId).delete();
    for (const f of game.folders.filter((f) => f.getFlag("${M}", "folderOf") === hero.uuid)) await f.delete();
    await hero.delete();
  }
`;

const READ_SCHEME = `
  const ui = game.settings.get("core", "uiConfig");
  return foundry.utils.deepClone(ui.toObject?.() ?? ui).colorScheme;
`;

async function setScheme(scheme: unknown): Promise<void> {
  await evaluate(
    gm.page,
    `const cur = game.settings.get("core", "uiConfig");
     const ui = foundry.utils.deepClone(cur.toObject?.() ?? cur);
     ui.colorScheme = arg;
     await game.settings.set("core", "uiConfig", ui);`,
    scheme,
  );
  await gm.page.waitForTimeout(SETTLE_MS);
}

/** Sets a window's width, its height to the screen's, and lets it settle. */
async function resize(appId: string, width: number): Promise<void> {
  await evaluate(
    gm.page,
    `foundry.applications.instances.get(arg.appId)
       .setPosition({ left: 20, top: 20, width: arg.width, height: window.innerHeight - 40 });`,
    { appId, width },
  );
  await gm.page.waitForTimeout(SETTLE_MS);
}

/** What is wrong in a window's content, each problem labelled `label`. */
async function problemsIn(appId: string, label: string): Promise<string[]> {
  const selector = `#${appId} .window-content`;
  const page = gm.page;
  const [groups, helps, wide] = [
    await page.evaluate(collectGroups, selector),
    await page.evaluate(collectHelps, selector),
    await page.evaluate(collectSpills, selector),
  ];
  return layoutProblems({ groups, helps, ...wide }).map(
    (problem) => `${label}: ${problem}`,
  );
}

async function bastionProblems(theme: string): Promise<string[]> {
  const appId = `${M}-bastion-${heroId}`;
  await evaluate(
    gm.page,
    `await game.modules.get("${M}").api.bastion.open(arg, "overview");`,
    heroUuid,
  );
  const win = gm.page.locator(`#${appId}`);
  await expect(win.locator('[data-ib-panel="overview"]')).toBeVisible();
  const found: string[] = [];
  for (const tab of TABS) {
    await win.locator(`[data-ib-tab="${tab}"]`).click();
    await expect(win.locator(`[data-ib-panel="${tab}"]`)).toBeVisible();
    for (const width of WIDTHS) {
      await resize(appId, width);
      found.push(...(await problemsIn(appId, `${tab} ${width} ${theme}`)));
    }
  }
  await evaluate(
    gm.page,
    `await foundry.applications.instances.get(arg)?.close();`,
    appId,
  );
  return found;
}

async function consoleProblems(theme: string): Promise<string[]> {
  const appId = `${M}-console`;
  await evaluate(gm.page, `game.modules.get("${M}").api.bastion.console();`);
  await expect(gm.page.locator(`#${appId} .ib-prow`).first()).toBeVisible();
  // Every part open: "How to run a bastion turn" and each character.
  await evaluate(
    gm.page,
    `for (const d of document.querySelectorAll("#${appId} details")) d.open = true;`,
  );
  const found: string[] = [];
  for (const width of WIDTHS) {
    await resize(appId, width);
    found.push(...(await problemsIn(appId, `console ${width} ${theme}`)));
  }
  await evaluate(
    gm.page,
    `await foundry.applications.instances.get(arg)?.close();`,
    appId,
  );
  return found;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  await gm.page.evaluate(installLayoutHelpers);
  await gm.page.evaluate(installEdgeHelpers);
  savedScheme = await evaluate(gm.page, READ_SCHEME);
  const made = await evaluate<{ id: string; uuid: string }>(
    gm.page,
    `${CLEAN}
    const hero = await Actor.create({ name: "E2E Layout Hero", type: "character" });
    // dnd5e shows the Bastion tab from level 5; nine rooms need level 17.
    await hero.createEmbeddedDocuments("Item", [{ name: "E2E Layout Fighter", type: "class", system: { levels: 17 } }]);
    const pack = game.packs.get("dnd-dungeon-masters-guide.bastions");
    const index = await pack.getIndex();
    const items = [];
    for (const name of arg.rooms) {
      const item = (await pack.getDocument(index.find((i) => i.name === name)._id)).toObject();
      items.push({ ...item, name: name === "Workshop" ? arg.long : "E2E Layout " + name,
        system: { ...item.system, building: { built: true } } });
    }
    await hero.createEmbeddedDocuments("Item", items);
    return { id: hero.id, uuid: hero.uuid };`,
    { rooms: ROOMS, long: LONG_NAME },
  );
  heroId = made.id;
  heroUuid = made.uuid;
  await expect
    .poll(
      () =>
        evaluate<boolean>(
          gm.page,
          `return !!game.actors.get(arg).getFlag("${M}", "bastionActor");`,
          heroId,
        ),
      { timeout: 20_000 },
    )
    .toBe(true);
});

test.afterAll(async () => {
  await setScheme(savedScheme);
  await evaluate(gm.page, CLEAN);
  await gm.close();
});

for (const theme of THEMES) {
  test(`the Bastion window's tabs fit at 420 and 640 px in the ${theme} theme`, async () => {
    // Arrange
    await setScheme({ applications: theme, interface: theme });

    // Act
    const problems = await bastionProblems(theme);

    // Assert
    expect(problems).toEqual([]);
  });

  test(`the Turn Console fits at 420 and 640 px in the ${theme} theme`, async () => {
    // Arrange
    await setScheme({ applications: theme, interface: theme });

    // Act
    const problems = await consoleProblems(theme);

    // Assert
    expect(problems).toEqual([]);
    expect(gm.errors).toEqual([]);
  });
}
