// Checks the running test world by hand, adapted from Modular A/V's: a
// GM and a player join, each of the family's modules is active, the core
// is ready with its frozen api, and no errors reach the console.
// Screenshots go to test-results/foundry/.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "@playwright/test";
import {
  listModulePackages,
  type ModulePackage,
  ROOT,
} from "../../tools/workspace.ts";
import { type FoundryEnv, loadFoundryEnv } from "./env.ts";
import { joinAs } from "./session.ts";

const USERS = ["Gamemaster", "Player1"] as const;
const CORE_ID = "immersive-bastions";
const OUT = join(ROOT, "test-results", "foundry");

interface ModuleState {
  readonly id: string;
  readonly active: boolean;
  readonly apiVersion: unknown;
  readonly apiFrozen: boolean;
  readonly phase: unknown;
}

function readModuleState(
  page: Page,
  ids: readonly string[],
): Promise<readonly ModuleState[]> {
  return page.evaluate((wanted) => {
    interface Api {
      readonly version?: unknown;
      readonly state?: { get(): { readonly phase?: unknown } };
    }
    const g = globalThis as unknown as {
      game: {
        modules: {
          get(id: string): { active: boolean; api?: Api } | undefined;
        };
      };
    };
    return wanted.map((id) => {
      const mod = g.game.modules.get(id);
      return {
        id,
        active: mod?.active ?? false,
        apiVersion: mod?.api?.version,
        apiFrozen: mod?.api ? Object.isFrozen(mod.api) : false,
        phase: mod?.api?.state?.get().phase,
      };
    });
  }, ids);
}

async function builtVersion(mod: ModulePackage): Promise<string> {
  const text = await readFile(join(mod.dir, "dist", "module.json"), "utf8");
  return (JSON.parse(text) as { version: string }).version;
}

/** What is wrong with one module as this user sees it. */
async function problemsOf(
  state: ModuleState,
  mod: ModulePackage,
): Promise<readonly string[]> {
  if (!state.active) return [`${state.id} is not active`];
  // Only the core must have an api; one that has one keeps it versioned
  // and frozen.
  if (state.apiVersion === undefined && state.id !== CORE_ID) return [];
  const problems: string[] = [];
  if (state.apiVersion !== (await builtVersion(mod)))
    problems.push(`${state.id} api version ${String(state.apiVersion)}`);
  if (!state.apiFrozen) problems.push(`${state.id} api is not frozen`);
  if (state.id === CORE_ID && state.phase !== "ready")
    problems.push(`${state.id} phase ${String(state.phase)}`);
  return problems;
}

async function checkUser(
  browser: Browser,
  { url, userPassword: password }: FoundryEnv,
  user: string,
): Promise<readonly string[]> {
  const page = await joinAs(browser, url, { name: user, password });
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`page: ${e.message}`));
  await page.reload();
  await page.waitForFunction(
    () => (globalThis as { game?: { ready?: boolean } }).game?.ready === true,
  );
  const modules = await listModulePackages();
  const states = await readModuleState(
    page,
    modules.map((m) => m.id),
  );
  const found = await Promise.all(
    modules.map((mod) => {
      const state = states.find((s) => s.id === mod.id);
      return state
        ? problemsOf(state, mod)
        : Promise.resolve([`${mod.id} was not read`]);
    }),
  );
  await page.screenshot({ path: join(OUT, `${user}.png`) });
  await page.context().close();
  return [...errors, ...found.flat()];
}

const env = loadFoundryEnv();
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  let failed = false;
  for (const user of USERS) {
    const problems = await checkUser(browser, env, user);
    failed ||= problems.length > 0;
    console.log(
      problems.length === 0
        ? `${user}: ok`
        : `${user}: FAIL\n  ${problems.join("\n  ")}`,
    );
  }
  console.log(`Screenshots: ${OUT}`);
  process.exitCode = failed ? 1 : 0;
} finally {
  await browser.close();
}
