// Windows that load on demand, end to end: a page loads no window chunk
// until a window opens, a player never loads the GM's windows or the GM's
// services, a chunk is fetched once, and a chunk that fails to load is
// reported and tried again on the next open. Everything a test creates is
// named "E2E Lazy" and deleted afterwards.
import { expect, test, type Page } from "@playwright/test";
import { joinWorld, type Visitor } from "./world.ts";

const M = "immersive-bastions";
const CONSOLE = `#${M}-console`;
/**
 * A window's chunk, the event choices' or outcomes' dialogs, or the GM's
 * services (which a GM's page loads at startup, with the event dialogs),
 * or the slot table's rules they share with the slot table window:
 * `<name>-<hash>.js` next to the module's entry. Other files chunks
 * share are named by the bundler after whatever they hold, so they aren't
 * listed.
 */
const CHUNK =
  /\/modules\/immersive-bastions\/(bastion-window-chunk|console-window|run-window|presets-window|slot-table-window|charm-items-window|gm-services|slot-table-setting|event-ask|outcome-ask)-[\w-]{8}\.js$/;
const CONSOLE_CHUNK = `**/modules/${M}/console-window-*.js`;

interface Ctx {
  heroId: string;
  heroUuid: string;
}

let gm: Visitor;
let player: Visitor;
let ctx: Ctx;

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

const CLEAN = `
  for (const a of foundry.applications.instances.values()) if (a.id === "${M}-console") await a.close();
  for (const a of game.actors.filter((a) => a.name.startsWith("E2E Lazy"))) await a.delete();
`;

interface Fetched {
  /** The chunks, by name, in order. */
  readonly chunks: string[];
  /** Each address the module's entry was fetched from. */
  readonly entries: string[];
}

/** What a page fetches of the module from now on. */
function recordFetches(page: Page): Fetched {
  const fetched: Fetched = { chunks: [], entries: [] };
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    const name = CHUNK.exec(pathname)?.[1];
    if (name) fetched.chunks.push(name);
    if (pathname.endsWith(`/modules/${M}/${M}.js`))
      fetched.entries.push(request.url());
  });
  return fetched;
}

/** Loads the page again, recording what it fetches from the start. */
async function reloadRecording(page: Page): Promise<Fetched> {
  const fetched = recordFetches(page);
  await page.reload();
  await page.waitForFunction(
    () => (globalThis as { game?: { ready?: boolean } }).game?.ready === true,
  );
  return fetched;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  gm = await joinWorld(browser, "Gamemaster");
  ctx = await evaluate<Ctx>(
    gm.page,
    `${CLEAN}
    const playerId = game.users.getName("Player1").id;
    const hero = await Actor.create({ name: "E2E Lazy Hero", type: "character",
      ownership: { default: 0, [playerId]: 3 } });
    return { heroId: hero.id, heroUuid: hero.uuid };`,
  );
  player = await joinWorld(browser, "Player1");
});

test.afterAll(async () => {
  await evaluate(gm.page, CLEAN);
  await player.close();
  await gm.close();
});

test("a player's page loads no chunk until the Bastion window opens, and never a GM window", async () => {
  // Arrange
  const { chunks, entries } = await reloadRecording(player.page);
  const startup = [...chunks];

  // Act
  const opened = await evaluate<{
    bastion: boolean;
    console: boolean;
    charmItems: boolean;
  }>(
    player.page,
    `const api = game.modules.get("${M}").api.bastion;
    return { bastion: api.open(arg.heroUuid), console: api.console(), charmItems: api.charmItems() };`,
    ctx,
  );

  // Assert
  expect(startup).toEqual([]);
  expect(opened).toEqual({ bastion: true, console: false, charmItems: false });
  await expect(
    player.page.locator(`#${M}-bastion-${ctx.heroId}`),
  ).toBeVisible();
  expect(chunks).toEqual(["bastion-window-chunk"]);
  // The chunk imports the entry from the address the page loaded it from,
  // so the entry runs once and the chunk shares its state.
  expect(new Set(entries).size).toBe(1);
  expect(player.errors).toEqual([]);
});

test("a chunk that fails to load is reported, the next open works, and a chunk is fetched once", async () => {
  // Arrange: the console's chunk can't be fetched, once.
  const { chunks } = await reloadRecording(gm.page);
  await gm.page.route(CONSOLE_CHUNK, (route) => route.abort());
  const before = gm.errors.length;

  // Act: the first open fails.
  const first = await evaluate<boolean>(
    gm.page,
    `return game.modules.get("${M}").api.bastion.console();`,
  );

  // Assert: refused nowhere, reported to the GM, logged.
  expect(first).toBe(true);
  await expect(
    gm.page.locator("#notifications .notification.error", {
      hasText: "This window couldn't load. Reload the page and try again.",
    }),
  ).toBeVisible();
  await expect(gm.page.locator(CONSOLE)).toHaveCount(0);
  expect(gm.errors.slice(before).join("\n")).toContain("Immersive Bastions |");

  // Act: the chunk is back; the next open loads it, and later opens reuse it.
  await gm.page.unroute(CONSOLE_CHUNK);
  await evaluate(gm.page, `game.modules.get("${M}").api.bastion.console();`);
  await expect(gm.page.locator(CONSOLE)).toBeVisible();
  await evaluate(
    gm.page,
    `for (const a of foundry.applications.instances.values()) if (a.id === "${M}-console") await a.close();
    game.modules.get("${M}").api.bastion.console();`,
  );
  await expect(gm.page.locator(CONSOLE)).toBeVisible();

  // Assert: two fetches of the console's chunk, the failed one and one more.
  expect(chunks.filter((name) => name === "console-window")).toHaveLength(2);
});
