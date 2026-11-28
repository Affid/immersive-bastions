/**
 * Runs before every test file: the Foundry globals that source code reads
 * directly, and nothing more.
 */
import { DELETED } from "./deletion-stand-in.ts";

(globalThis as { _del?: unknown })._del = DELETED;
