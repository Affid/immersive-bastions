// Helpers for the end-to-end tests in this project's Foundry world: each
// user joins in a browser context of their own and reads the core
// through `game.modules.get("immersive-bastions").api`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser, Locator, Page } from "@playwright/test";
import { loadFoundryEnv } from "../../scripts/foundry/env.ts";
import { joinAs } from "../../scripts/foundry/session.ts";

const env = loadFoundryEnv();
export const FOUNDRY_URL = env.url;

/** The version the build stamped into a package's module.json. */
export function builtVersion(packageDir: string): string {
  const manifest = join(
    import.meta.dirname,
    "..",
    "..",
    "packages",
    packageDir,
    "dist",
    "module.json",
  );
  try {
    return (JSON.parse(readFileSync(manifest, "utf8")) as { version: string })
      .version;
  } catch (error: unknown) {
    throw new Error(`No built ${manifest}: run pnpm build first`, {
      cause: error,
    });
  }
}

/** What a user's page shows of the core and of Foundry. */
export interface CoreSeen {
  readonly active: boolean;
  readonly version: unknown;
  readonly frozen: boolean;
  readonly phase: unknown;
  /** Foundry's own `game.user.isGM`. */
  readonly isGM: unknown;
}

export interface Visitor {
  readonly page: Page;
  /** Console errors and page errors since the user joined: none expected. */
  readonly errors: readonly string[];
  core(): Promise<CoreSeen>;
  close(): Promise<void>;
}

function readCore(page: Page): Promise<CoreSeen> {
  return page.evaluate(() => {
    interface Api {
      readonly version?: unknown;
      readonly state?: { get(): { readonly phase?: unknown } };
    }
    const g = globalThis as unknown as {
      game: {
        user?: { isGM?: unknown };
        modules: {
          get(id: string): { active: boolean; api?: Api } | undefined;
        };
      };
    };
    const mod = g.game.modules.get("immersive-bastions");
    return {
      active: mod?.active ?? false,
      version: mod?.api?.version,
      frozen: mod?.api !== undefined && Object.isFrozen(mod.api),
      phase: mod?.api?.state?.get().phase,
      isGM: g.game.user?.isGM,
    };
  });
}

/**
 * Foundry v14's warning for a `-=key` or `==key` in an update; counted as
 * an error, so the old keys can't come back unseen.
 */
const OLD_KEY_WARNING = /forced (deletion|replacement)/i;

/**
 * Joins the world as `name`, then loads it again with errors recorded;
 * `canvas: true` draws the map, which the tests otherwise skip.
 */
export async function joinWorld(
  browser: Browser,
  name: string,
  options: { readonly canvas?: boolean } = {},
): Promise<Visitor> {
  const page = await joinAs(
    browser,
    FOUNDRY_URL,
    { name, password: env.userPassword },
    { canvas: options.canvas === true },
  );
  const errors: string[] = [];
  page.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error") errors.push(`console: ${text}`);
    else if (OLD_KEY_WARNING.test(text)) errors.push(`deprecated: ${text}`);
  });
  page.on("pageerror", (error) => errors.push(`page: ${error.message}`));
  await page.reload();
  await page.waitForFunction(
    () => (globalThis as { game?: { ready?: boolean } }).game?.ready === true,
  );
  return {
    page,
    errors,
    core: () => readCore(page),
    close: () => page.context().close(),
  };
}

/**
 * Joins as `name` with this module's files blocked in that one tab, so
 * dnd5e runs there alone; the world's module list is untouched. The
 * failed load logs errors, so none are recorded. Only for building a
 * world dnd5e ran without the module, with no other GM connected.
 */
export async function joinWithoutModule(
  browser: Browser,
  name: string,
): Promise<Page> {
  return joinAs(
    browser,
    FOUNDRY_URL,
    { name, password: env.userPassword },
    {},
    async (context) => {
      await context.route(/\/modules\/immersive-bastions\//, (r) => r.abort());
    },
  );
}

/**
 * Types a name into dnd5e's Compendium Browser search box. The browser
 * searches on a key press, so a plain fill doesn't filter the list.
 */
export async function searchBrowser(
  browser: Locator,
  name: string,
): Promise<void> {
  const search = browser.locator("search input[name='name']");
  await search.fill(name);
  await search.press("End");
}
