// Logging users into the running world and acting inside Foundry's client.
import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  Page,
} from "@playwright/test";

const READY_TIMEOUT_MS = 60_000;

export interface WorldUser {
  readonly name: string;
  /** Foundry's CONST.USER_ROLES value. */
  readonly role: number;
}

/** Foundry refused a user's password. */
export class JoinRefused extends Error {}

/** Waits until Foundry's client on `page` is ready. */
async function untilReady(page: Page): Promise<void> {
  await page.waitForURL(/\/game$/, { timeout: READY_TIMEOUT_MS });
  await page.waitForFunction(
    () => (globalThis as { game?: { ready?: boolean } }).game?.ready === true,
    null,
    { timeout: READY_TIMEOUT_MS },
  );
}

/** Fills in the join form; false when Foundry refuses the password. */
async function submitJoin(
  page: Page,
  url: string,
  userName: string,
  password: string,
): Promise<boolean> {
  await page.goto(`${url}/join`);
  const form = page.locator("#join-game-form");
  await form.locator('select[name="userId"]').selectOption({ label: userName });
  await form.locator('input[name="password"]').fill(password);
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname === "/join",
    ),
    form.locator('button[name="join"]').click(),
  ]);
  return response.ok();
}

/**
 * Opens a cookie-isolated context and joins the world as `userName`;
 * throws JoinRefused when Foundry refuses `password`. `prepare` runs on
 * the new context before the first page loads (to block a file, say).
 * `canvas: true` draws the canvas, for the few tests that need the map.
 */
export async function joinAs(
  browser: Browser,
  url: string,
  user: { readonly name: string; readonly password: string },
  contextOptions: BrowserContextOptions & { readonly canvas?: boolean } = {},
  prepare?: (context: BrowserContext) => Promise<void>,
): Promise<Page> {
  const { canvas = false, ...options } = contextOptions;
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    ...options,
  });
  await prepare?.(context);
  // Foundry's "no canvas" client setting: headless Chrome draws the canvas
  // in software, and three pages of it starved the A/V tests.
  await context.addInitScript((noCanvas) => {
    localStorage.setItem("core.noCanvas", String(noCanvas));
  }, !canvas);
  const page = await context.newPage();
  if (!(await submitJoin(page, url, user.name, user.password))) {
    await context.close();
    throw new JoinRefused(`Foundry refused the password for ${user.name}`);
  }
  await untilReady(page);
  return page;
}

/**
 * Sets the password of each user named; "" clears it. Foundry logs out a
 * user's sessions when it changes, this page's own included, so join
 * again afterwards. Needs a GM page.
 */
export async function setPasswords(
  page: Page,
  names: readonly string[],
  password: string,
): Promise<void> {
  await page
    .evaluate(
      async ({ names, password }) => {
        const g = globalThis as unknown as {
          game: {
            users: { getName(name: string): { id: string } | undefined };
          };
          User: {
            updateDocuments(data: object[], options: object): Promise<unknown>;
          };
        };
        const ids = names.flatMap((name) => {
          const id = g.game.users.getName(name)?.id;
          return id ? [id] : [];
        });
        // The client never holds a password, so "" would look unchanged
        // and be dropped; Foundry's own user sheet wipes one this way.
        await g.User.updateDocuments(
          ids.map((_id) => ({ _id, password })),
          { diff: false },
        );
      },
      { names, password },
    )
    // Logged out while the update returns: the page has gone.
    .catch((error: unknown) => {
      if (!page.isClosed() && !/context|destroyed|closed/i.test(String(error)))
        throw error;
    });
}

/**
 * Creates missing users, with `password`, and sets the role of existing
 * ones. Needs a GM page.
 */
export async function ensureUsers(
  page: Page,
  users: readonly WorldUser[],
  password: string,
): Promise<readonly string[]> {
  return page.evaluate(
    async ({ wanted, password }) => {
      interface UserDoc {
        name: string;
        role: number;
        update(data: object): Promise<unknown>;
      }
      const g = globalThis as unknown as {
        game: { users: { getName(name: string): UserDoc | undefined } };
        User: { createDocuments(data: object[]): Promise<unknown> };
      };
      const missing = wanted.filter((u) => !g.game.users.getName(u.name));
      const wrongRole = wanted.flatMap((u) => {
        const doc = g.game.users.getName(u.name);
        return doc && doc.role !== u.role ? [{ doc, role: u.role }] : [];
      });
      if (missing.length > 0)
        await g.User.createDocuments(missing.map((u) => ({ ...u, password })));
      await Promise.all(wrongRole.map(({ doc, role }) => doc.update({ role })));
      return [
        ...missing.map((u) => `created ${u.name}`),
        ...wrongRole.map((w) => `set role of ${w.doc.name}`),
      ];
    },
    { wanted: users, password },
  );
}

/** Enables modules in the world; returns true when Foundry needs a reload. */
export async function enableModules(
  page: Page,
  ids: readonly string[],
): Promise<boolean> {
  return page.evaluate(async (wanted) => {
    const g = globalThis as unknown as {
      game: {
        settings: {
          get(ns: string, key: string): Record<string, boolean>;
          set(ns: string, key: string, value: object): Promise<unknown>;
        };
      };
    };
    const current = g.game.settings.get("core", "moduleConfiguration");
    if (wanted.every((id) => current[id] === true)) return false;
    await g.game.settings.set("core", "moduleConfiguration", {
      ...current,
      ...Object.fromEntries(wanted.map((id) => [id, true])),
    });
    return true;
  }, ids);
}

export async function reloadWorld(page: Page): Promise<void> {
  await page.reload();
  await page.waitForFunction(
    () => (globalThis as { game?: { ready?: boolean } }).game?.ready === true,
    null,
    {
      timeout: READY_TIMEOUT_MS,
    },
  );
}
