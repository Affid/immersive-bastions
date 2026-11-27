// The core in this project's Foundry world: built, linked and enabled
// (pnpm foundry:setup), it starts for each kind of user.
import { expect, test } from "@playwright/test";
import { builtVersion, joinWorld } from "./world.ts";

const BUILT_VERSION = builtVersion("core");

const USERS = [
  { name: "Gamemaster", isGM: true },
  // Foundry counts an Assistant GM as a GM, as the fake Foundry does.
  { name: "Assistant", isGM: true },
  { name: "Player1", isGM: false },
] as const;

for (const user of USERS) {
  test(`the core is ready for ${user.name}, with its api frozen`, async ({
    browser,
  }) => {
    // Arrange
    const visitor = await joinWorld(browser, user.name);

    // Act
    const seen = await visitor.core();
    await visitor.close();

    // Assert
    expect(visitor.errors).toEqual([]);
    expect(seen).toEqual({
      active: true,
      version: BUILT_VERSION,
      frozen: true,
      phase: "ready",
      isGM: user.isGM,
    });
  });
}
