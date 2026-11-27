// The test world: what setup-world.ts makes and the end-to-end tests use.
import type { WorldUser } from "./session.ts";

export const TEST_WORLD = {
  id: "immersive-bastions-test",
  title: "Immersive Bastions test",
  system: "dnd5e",
} as const;

/** Foundry's CONST.USER_ROLES. */
const PLAYER = 1;
const ASSISTANT = 3;
const GAMEMASTER = 4;

/**
 * An Assistant GM, to check that only one GM's client does the work;
 * two players, to check that each manages only their own bastion.
 */
export const TEST_USERS: readonly WorldUser[] = [
  { name: "Gamemaster", role: GAMEMASTER },
  { name: "Assistant", role: ASSISTANT },
  { name: "Player1", role: PLAYER },
  { name: "Player2", role: PLAYER },
];

/**
 * Modules that exist for the tests only, linked and enabled with the
 * workspace's. None yet.
 */
export const TEST_MODULES: readonly { id: string; dir: string }[] = [];

/**
 * Installed modules enabled in the test world when present. The DMG
 * module is paid content: tests must pass without it, so it is never
 * required.
 */
export const OPTIONAL_MODULES: readonly string[] = [
  "dnd-dungeon-masters-guide",
];
