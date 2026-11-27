// Links every built module's dist/ into Foundry's Data/modules/<id>, and
// the modules for the tests only (test-world.ts), never replacing what is
// there already. Run `pnpm build` first.
import { lstat, mkdir, readlink, symlink } from "node:fs/promises";
import { join } from "node:path";
import { listModulePackages } from "../../tools/workspace.ts";
import { loadFoundryEnv } from "./env.ts";
import { TEST_MODULES } from "./test-world.ts";

const modulesDir = join(loadFoundryEnv().dataDir, "Data", "modules");
await mkdir(modulesDir, { recursive: true });

/** Links `target` as module `id`; leaves anything else there alone. */
async function linkModule(id: string, target: string): Promise<void> {
  const link = join(modulesDir, id);
  const existing = await lstat(link).catch(() => undefined);
  if (existing?.isSymbolicLink() && (await readlink(link)) === target) {
    console.log(`${id}: already linked`);
  } else if (existing) {
    console.error(
      `${id}: ${link} exists and is not our link; leaving it alone`,
    );
    process.exitCode = 1;
  } else {
    await symlink(target, link, "dir");
    console.log(`${id}: linked ${link} -> ${target}`);
  }
}

for (const mod of await listModulePackages())
  await linkModule(mod.id, join(mod.dir, "dist"));
for (const mod of TEST_MODULES) await linkModule(mod.id, mod.dir);
