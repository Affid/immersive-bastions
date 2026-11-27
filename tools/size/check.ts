import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { readWorkers } from "../assets/workers.ts";
import type { ModulePackage } from "../workspace.ts";

/**
 * Each module's entry chunk has a byte budget (`immersiveBastions.entryBudgetBytes`
 * in its package.json), counted with the chunks it imports when it loads.
 * Service SDKs and effect code load lazily in `create()`, so a module that
 * imports them eagerly blows its budget here. Worker scripts have one too
 * (`immersiveBastions.workerBudgetBytes`).
 */
export interface SizeResult {
  readonly id: string;
  readonly bytes: number | undefined;
  readonly budget: number | undefined;
  readonly problem: string | undefined;
}

type BudgetKey = "entryBudgetBytes" | "styleBudgetBytes" | "workerBudgetBytes";

/** `import … from "./x.js"`, `import "./x.js"`, `export … from "./x.js"`. */
const STATIC_IMPORT = /^\s*(?:import|export)\b[^;'"()]*?["'](\.\/[^"']+)["']/gm;

/**
 * The bytes of a chunk and every chunk it imports statically, each once;
 * dynamic `import()` isn't followed. Undefined if the chunk isn't there.
 */
async function loadedBytes(file: string): Promise<number | undefined> {
  const seen = new Set<string>();
  const visit = async (path: string): Promise<number | undefined> => {
    if (seen.has(path)) return 0;
    seen.add(path);
    const text = await readFile(path, "utf8").catch(() => undefined);
    if (text === undefined) return undefined;
    const imports = [...text.matchAll(STATIC_IMPORT)].map((m) =>
      join(dirname(path), m[1] ?? ""),
    );
    let total = Buffer.byteLength(text);
    for (const imported of imports) total += (await visit(imported)) ?? 0;
    return total;
  };
  return visit(file);
}

async function readBudget(
  dir: string,
  key: BudgetKey = "entryBudgetBytes",
): Promise<number | undefined> {
  const pkg = JSON.parse(await readFile(join(dir, "package.json"), "utf8")) as {
    immersiveBastions?: Partial<Record<BudgetKey, unknown>>;
  };
  const budget = pkg.immersiveBastions?.[key];
  return typeof budget === "number" && budget > 0 ? budget : undefined;
}

/** Whether the module loads a script at all (a starter set loads none). */
export async function hasScript(mod: ModulePackage): Promise<boolean> {
  const manifest = JSON.parse(
    await readFile(join(mod.dir, "module.json"), "utf8"),
  ) as { esmodules?: unknown };
  return Array.isArray(manifest.esmodules) && manifest.esmodules.length > 0;
}

export async function checkEntrySize(mod: ModulePackage): Promise<SizeResult> {
  const budget = await readBudget(mod.dir);
  const entry = `dist/${mod.id}.js`;
  const bytes = await loadedBytes(join(mod.dir, entry));
  const problem =
    budget === undefined
      ? "package.json has no immersiveBastions.entryBudgetBytes"
      : bytes === undefined
        ? `${entry} not found: build first`
        : bytes > budget
          ? `entry is ${String(bytes)} bytes, over its budget of ${String(budget)}`
          : undefined;
  return { id: mod.id, bytes, budget, problem };
}

/** Each worker script with the chunks it imports, against the workers' budget. */
export async function checkWorkerSizes(
  mod: ModulePackage,
): Promise<readonly SizeResult[]> {
  const workers = readWorkers(mod.dir);
  if (workers.length === 0) return [];
  const budget = await readBudget(mod.dir, "workerBudgetBytes");
  return Promise.all(
    workers.map(async (worker) => {
      const file = `dist/${worker.path}`;
      const bytes = await loadedBytes(join(mod.dir, file));
      const problem =
        budget === undefined
          ? "package.json has no immersiveBastions.workerBudgetBytes"
          : bytes === undefined
            ? `${file} not found: build first`
            : bytes > budget
              ? `worker is ${String(bytes)} bytes, over its budget of ${String(budget)}`
              : undefined;
      return { id: `${mod.id}/${worker.path}`, bytes, budget, problem };
    }),
  );
}

/**
 * A UI module's stylesheets have a budget too (`immersiveBastions.styleBudgetBytes`):
 * its bundled `dist/<id>.css`, which every page loads, and any other
 * stylesheet copied from `public/`. Empty for a module without styles.
 */
export async function checkStyleSizes(
  mod: ModulePackage,
): Promise<readonly SizeResult[]> {
  const dist = join(mod.dir, "dist");
  const files = await readdir(dist).then(
    (names) => names.filter((name) => name.endsWith(".css")).sort(),
    () => [],
  );
  if (files.length === 0) return [];
  const budget = await readBudget(mod.dir, "styleBudgetBytes");
  return Promise.all(
    files.map(async (file) => {
      const { size: bytes } = await stat(join(dist, file));
      const problem =
        budget === undefined
          ? "package.json has no immersiveBastions.styleBudgetBytes"
          : bytes > budget
            ? `styles are ${String(bytes)} bytes, over their budget of ${String(budget)}`
            : undefined;
      const id = file === `${mod.id}.css` ? file : `${mod.id}/${file}`;
      return { id, bytes, budget, problem };
    }),
  );
}
