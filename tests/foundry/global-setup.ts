// Before the end-to-end tests: this project's Foundry must be running the
// test world. Fails at once, with what to run, rather than in each test.
import { request } from "@playwright/test";
import { runningWorld } from "../../scripts/foundry/admin.ts";
import { TEST_WORLD } from "../../scripts/foundry/test-world.ts";
import { FOUNDRY_URL } from "./world.ts";

export default async function globalSetup(): Promise<void> {
  const api = await request.newContext({ baseURL: FOUNDRY_URL });
  try {
    if ((await runningWorld(api)) !== TEST_WORLD.id)
      throw new Error(
        `Foundry at ${FOUNDRY_URL} isn't running the world "${TEST_WORLD.id}" (pnpm build && pnpm foundry:link && pnpm foundry:start, then pnpm foundry:setup)`,
      );
  } finally {
    await api.dispose();
  }
}
