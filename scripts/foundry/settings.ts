// Prints the local Foundry's app folder, data folder and port, one per
// line, for start.sh: the same settings, and checks, as the other
// scripts. Never the admin password.
import { loadFoundryEnv } from "./env.ts";

const { appDir, dataDir, port } = loadFoundryEnv();
console.log([appDir, dataDir, String(port)].join("\n"));
