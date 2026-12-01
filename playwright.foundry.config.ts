import { defineConfig, devices } from "@playwright/test";

/**
 * End to end in this project's Foundry world (`pnpm test:foundry`).
 * Foundry must be running the test world, with the modules built and
 * linked: pnpm build, pnpm foundry:link, pnpm foundry:start, then
 * pnpm foundry:setup. Not part of pnpm verify, which runs without it.
 */
export default defineConfig({
  testDir: "tests/foundry",
  testMatch: "*.spec.ts",
  outputDir: "test-results/foundry-e2e",
  globalSetup: "./tests/foundry/global-setup.ts",
  // Deletes what the run left in the shared world (tests/foundry/leftovers.ts).
  globalTeardown: "./tests/foundry/global-teardown.ts",
  forbidOnly: true,
  // One Foundry, one world: tests take turns.
  workers: 1,
  // Foundry loads in a few seconds here; a busy machine takes longer.
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  use: {
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
  },
});
