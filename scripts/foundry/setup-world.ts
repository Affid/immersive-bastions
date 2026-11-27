// Prepares this project's Foundry for testing, safe to run again at any
// time: administrator password, game system, test world, users, enabled
// modules. Adapted from Modular A/V's. Run `pnpm build && pnpm
// foundry:link` first so the modules are installed.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "@playwright/test";
import { listModulePackages } from "../../tools/workspace.ts";
import {
  createAdminClient,
  createWorld,
  findPackage,
  hasActiveWorld,
  installPackage,
  launchWorld,
  loginAsAdmin,
  runningWorld,
} from "./admin.ts";
import { type FoundryEnv, loadFoundryEnv } from "./env.ts";
import {
  enableModules,
  ensureUsers,
  joinAs,
  JoinRefused,
  reloadWorld,
  setPasswords,
} from "./session.ts";
import {
  OPTIONAL_MODULES,
  TEST_MODULES,
  TEST_USERS,
  TEST_WORLD,
} from "./test-world.ts";

const GM_REFUSED =
  "Foundry refused the Gamemaster's password: set FOUNDRY_USER_PASSWORD in .env.local to the one the world has, or clear it in Foundry's user configuration";

/** Joins as `user`; undefined when Foundry refuses the password. */
async function tryJoin(
  browser: Browser,
  url: string,
  user: { readonly name: string; readonly password: string },
): Promise<Page | undefined> {
  try {
    return await joinAs(browser, url, user);
  } catch (error: unknown) {
    if (error instanceof JoinRefused) return undefined;
    throw error;
  }
}

/**
 * Joins as the Gamemaster with the test users' password, empty for none.
 * A new world's Gamemaster has none: when one is set, every test user
 * gets it first.
 */
async function joinGamemaster(
  browser: Browser,
  env: FoundryEnv,
): Promise<Page> {
  const user = { name: "Gamemaster", password: env.userPassword };
  const page = await tryJoin(browser, env.url, user);
  if (page) return page;
  const open =
    env.userPassword === ""
      ? undefined
      : await tryJoin(browser, env.url, { ...user, password: "" });
  if (!open) throw new Error(GM_REFUSED);
  console.log("Users: setting the test users' password");
  const names = TEST_USERS.map((u) => u.name);
  await setPasswords(open, names, env.userPassword);
  await open.context().close();
  return joinAs(browser, env.url, user);
}

const env = loadFoundryEnv();
const data = join(env.dataDir, "Data");
const api = await createAdminClient(env.url);

if (await hasActiveWorld(api)) {
  const world = await runningWorld(api);
  if (world !== TEST_WORLD.id)
    throw new Error(
      `Foundry is running the world "${String(world)}", not "${TEST_WORLD.id}": return it to setup first`,
    );
  console.log(`World ${TEST_WORLD.id}: already running`);
} else {
  const login = await loginAsAdmin(
    api,
    env.adminPassword,
    join(env.dataDir, "Config"),
  );
  if (login === "password-set-restart-needed") {
    console.log(
      "Administrator password set. Restart Foundry (pnpm foundry:start), then run this again.",
    );
    process.exit(2);
  }
  console.log("Administrator: logged in");
  const systemFile = join(data, "systems", TEST_WORLD.system, "system.json");
  if (!existsSync(systemFile)) {
    console.log(`System ${TEST_WORLD.system}: installing`);
    await installPackage(
      api,
      await findPackage(api, "system", TEST_WORLD.system),
      "system",
      systemFile,
    );
  }
  const worldFile = join(data, "worlds", TEST_WORLD.id, "world.json");
  if (!existsSync(worldFile)) {
    console.log(`World ${TEST_WORLD.id}: creating`);
    await createWorld(api, TEST_WORLD, worldFile);
  }
  console.log(`World ${TEST_WORLD.id}: launching`);
  await launchWorld(api, TEST_WORLD.id);
}
await api.dispose();

const browser = await chromium.launch();
try {
  const gm = await joinGamemaster(browser, env);
  for (const change of await ensureUsers(gm, TEST_USERS, env.userPassword))
    console.log(`Users: ${change}`);
  const moduleIds = [
    ...(await listModulePackages()).map((m) => m.id),
    ...TEST_MODULES.map((m) => m.id),
    ...OPTIONAL_MODULES.filter((id) =>
      existsSync(join(data, "modules", id, "module.json")),
    ),
  ];
  if (await enableModules(gm, moduleIds)) {
    console.log(`Modules: enabled ${moduleIds.join(", ")}`);
    await reloadWorld(gm);
  }
  console.log("Test world ready.");
} finally {
  await browser.close();
}
