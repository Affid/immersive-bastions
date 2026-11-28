import { readdir, readFile, stat } from "node:fs/promises";
import { basename, isAbsolute, join, relative } from "node:path";
import { readWorkers } from "../assets/workers.ts";
import type { ModulePackage } from "../workspace.ts";
import { type FileImports, readImports } from "./imports.ts";

/**
 * Each module's entry chunk has a byte budget (`immersiveBastions.entryBudgetBytes`
 * in its package.json), counted with the chunks it imports when it loads.
 * Code loaded on demand with `import()` goes in chunks of its own, each
 * with a budget (`immersiveBastions.chunkBudgetBytes`), counted with what
 * it imports that the entry doesn't already load. Worker scripts have one
 * too (`immersiveBastions.workerBudgetBytes`).
 */
export interface SizeResult {
  readonly id: string;
  readonly bytes: number | undefined;
  readonly budget: number | undefined;
  readonly problem: string | undefined;
}

type BudgetKey =
  | "entryBudgetBytes"
  | "chunkBudgetBytes"
  | "styleBudgetBytes"
  | "workerBudgetBytes";

/** A built file's size and what it imports. */
interface Loaded {
  readonly bytes: number;
  readonly imports: FileImports;
}

/** Undefined for a file that isn't there. */
type Reader = (path: string) => Promise<Loaded | undefined>;

/** An on-demand chunk, `import()`ed by `from`. */
interface Chunk {
  readonly file: string;
  readonly from: string;
  /**
   * The chunk and what it imports statically that the entry doesn't load;
   * undefined if the chunk isn't there.
   */
  readonly files: readonly string[] | undefined;
}

/** An `import()` in `file` whose target isn't a literal. */
interface NonLiteralImport {
  readonly file: string;
  readonly argument: string;
}

/** Vite names chunks `[name]-[hash].js`, the hash 8 characters of base64url. */
const VITE_HASH = /(?<=.)-[\w-]{8}$/;

const isMissing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/** Whether `path` lies inside the folder `root`. */
const isInside = (root: string, path: string): boolean => {
  const rel = relative(root, path);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
};

/**
 * Reads and parses each file of the module's `dist` once per check; a
 * built file that imports one from elsewhere stops the check.
 */
function cachedReader(mod: ModulePackage): Reader {
  const dist = join(mod.dir, "dist");
  const cache = new Map<string, Promise<Loaded | undefined>>();
  return (path) => {
    if (!isInside(dist, path))
      return Promise.reject(
        new Error(
          `${relative(mod.dir, path)} is outside dist: a built file imports it`,
        ),
      );
    const cached = cache.get(path);
    if (cached !== undefined) return cached;
    const loaded = readFile(path, "utf8").then(
      (text) => ({
        bytes: Buffer.byteLength(text),
        imports: readImports(path, text),
      }),
      (error: unknown) => {
        if (isMissing(error)) return undefined;
        throw error;
      },
    );
    cache.set(path, loaded);
    return loaded;
  };
}

/**
 * `start` and every file it imports statically, each once, in the order
 * found, leaving out those in `skip`. Undefined if `start` isn't there.
 */
async function staticClosure(
  read: Reader,
  start: string,
  skip: ReadonlySet<string> = new Set(),
): Promise<readonly string[] | undefined> {
  if ((await read(start)) === undefined) return undefined;
  const grow = async (
    found: readonly string[],
    frontier: readonly string[],
  ): Promise<readonly string[]> => {
    if (frontier.length === 0) return found;
    const loaded = await Promise.all(frontier.map(read));
    const next = [
      ...new Set(loaded.flatMap((l) => l?.imports.staticFiles ?? [])),
    ].filter((path) => !found.includes(path) && !skip.has(path));
    return grow([...found, ...next], next);
  };
  return grow(skip.has(start) ? [] : [start], [start]);
}

/** The bytes of these files; one that isn't there counts nothing. */
async function totalBytes(
  read: Reader,
  files: readonly string[],
): Promise<number> {
  const loaded = await Promise.all(files.map(read));
  return loaded.reduce((sum, l) => sum + (l?.bytes ?? 0), 0);
}

/** A file and all it imports statically, each once; undefined if it isn't there. */
async function loadedBytes(
  read: Reader,
  file: string,
): Promise<number | undefined> {
  const files = await staticClosure(read, file);
  return files === undefined ? undefined : totalBytes(read, files);
}

/** The literal `import()` targets and the non-literal ones in these files. */
async function scanDynamic(
  read: Reader,
  files: readonly string[],
): Promise<{
  readonly targets: readonly Omit<Chunk, "files">[];
  readonly nonLiteral: readonly NonLiteralImport[];
}> {
  const loaded = await Promise.all(files.map(read));
  const imports = (i: number): FileImports | undefined => loaded[i]?.imports;
  return {
    targets: files.flatMap((from, i) =>
      (imports(i)?.dynamicFiles ?? []).map((file) => ({ file, from })),
    ),
    nonLiteral: files.flatMap((file, i) =>
      (imports(i)?.nonLiteralImports ?? []).map((argument) => ({
        file,
        argument,
      })),
    ),
  };
}

interface Found {
  readonly chunks: readonly Chunk[];
  readonly nonLiteral: readonly NonLiteralImport[];
  readonly scanned: ReadonlySet<string>;
}

/**
 * Every chunk `import()`ed from the entry's files, then from each chunk's
 * own files, each once, in the order found.
 */
async function findChunks(
  read: Reader,
  entryFiles: readonly string[],
): Promise<Found> {
  const entry = new Set(entryFiles);
  const step = async (
    found: Found,
    files: readonly string[],
  ): Promise<Found> => {
    const { targets, nonLiteral } = await scanDynamic(read, files);
    const known = new Set(found.chunks.map((c) => c.file));
    const fresh = targets.filter(
      (t, i) =>
        !known.has(t.file) && targets.findIndex((u) => u.file === t.file) === i,
    );
    const chunks = await Promise.all(
      fresh.map(async (t) => ({
        ...t,
        files: await staticClosure(read, t.file, entry),
      })),
    );
    const scanned = new Set([...found.scanned, ...files]);
    const next = [...new Set(chunks.flatMap((c) => c.files ?? []))].filter(
      (path) => !scanned.has(path),
    );
    const result = {
      chunks: [...found.chunks, ...chunks],
      nonLiteral: [...found.nonLiteral, ...nonLiteral],
      scanned,
    };
    return next.length === 0 ? result : step(result, next);
  };
  return step({ chunks: [], nonLiteral: [], scanned: new Set() }, entryFiles);
}

async function readBudget(
  dir: string,
  key: BudgetKey,
): Promise<number | undefined> {
  const pkg = JSON.parse(await readFile(join(dir, "package.json"), "utf8")) as {
    immersiveBastions?: Partial<Record<BudgetKey, unknown>>;
  };
  const budget = pkg.immersiveBastions?.[key];
  return typeof budget === "number" && budget > 0 ? budget : undefined;
}

/** What's wrong with a script of `bytes` (read from `file`) against `budget`. */
function sizeProblem(
  what: "entry" | "chunk" | "worker",
  key: BudgetKey,
  budget: number | undefined,
  bytes: number | undefined,
  file: string,
): string | undefined {
  if (budget === undefined)
    return `package.json has no immersiveBastions.${key}`;
  if (bytes === undefined) return `${file} not found: build first`;
  return bytes > budget
    ? `${what} is ${String(bytes)} bytes, over its budget of ${String(budget)}`
    : undefined;
}

/** Whether the module loads a script at all (a starter set loads none). */
export async function hasScript(mod: ModulePackage): Promise<boolean> {
  const manifest = JSON.parse(
    await readFile(join(mod.dir, "module.json"), "utf8"),
  ) as { esmodules?: unknown };
  return Array.isArray(manifest.esmodules) && manifest.esmodules.length > 0;
}

const entryFile = (mod: ModulePackage): string => `dist/${mod.id}.js`;

export async function checkEntrySize(mod: ModulePackage): Promise<SizeResult> {
  const key = "entryBudgetBytes";
  const budget = await readBudget(mod.dir, key);
  const entry = entryFile(mod);
  const bytes = await loadedBytes(cachedReader(mod), join(mod.dir, entry));
  const problem = sizeProblem("entry", key, budget, bytes, entry);
  return { id: mod.id, bytes, budget, problem };
}

/** A chunk's name without Vite's hash, under the module's id. */
const chunkId = (mod: ModulePackage, file: string): string =>
  `${mod.id}/${basename(file, ".js").replace(VITE_HASH, "")}`;

async function chunkResult(
  read: Reader,
  mod: ModulePackage,
  chunk: Chunk,
  budget: number | undefined,
): Promise<SizeResult> {
  const id = chunkId(mod, chunk.file);
  const rel = (path: string): string => relative(mod.dir, path);
  if (chunk.files === undefined) {
    const problem = `${rel(chunk.from)} imports ${rel(chunk.file)}, which is missing: build first`;
    return { id, bytes: undefined, budget, problem };
  }
  const bytes = await totalBytes(read, chunk.files);
  const key = "chunkBudgetBytes";
  const problem = sizeProblem("chunk", key, budget, bytes, rel(chunk.file));
  return { id, bytes, budget, problem };
}

/**
 * Each chunk the module loads on demand, found by following literal
 * `import()` targets from the entry's files and from each chunk's, with
 * the files it imports that the entry doesn't load, against the chunks'
 * budget. A target missing from `dist` fails, and so does an `import()`
 * whose target isn't a literal, since it can't be checked. Empty for a
 * module without such chunks, or not built yet (the entry's check says so).
 */
export async function checkChunkSizes(
  mod: ModulePackage,
): Promise<readonly SizeResult[]> {
  const read = cachedReader(mod);
  const entryFiles = await staticClosure(read, join(mod.dir, entryFile(mod)));
  if (entryFiles === undefined) return [];
  const { chunks, nonLiteral } = await findChunks(read, entryFiles);
  if (chunks.length === 0 && nonLiteral.length === 0) return [];
  const budget = await readBudget(mod.dir, "chunkBudgetBytes");
  const computed = nonLiteral.map(({ file, argument }) => ({
    id: `${mod.id}/${basename(file)}`,
    bytes: undefined,
    budget,
    problem: `${relative(mod.dir, file)} has import(${argument}), whose target isn't a literal: it can't be checked`,
  }));
  return [
    ...(await Promise.all(
      chunks.map((c) => chunkResult(read, mod, c, budget)),
    )),
    ...computed,
  ];
}

/** Each worker script with the chunks it imports, against the workers' budget. */
export async function checkWorkerSizes(
  mod: ModulePackage,
): Promise<readonly SizeResult[]> {
  const workers = readWorkers(mod.dir);
  if (workers.length === 0) return [];
  const key = "workerBudgetBytes";
  const budget = await readBudget(mod.dir, key);
  const read = cachedReader(mod);
  return Promise.all(
    workers.map(async (worker) => {
      const file = `dist/${worker.path}`;
      const bytes = await loadedBytes(read, join(mod.dir, file));
      const problem = sizeProblem("worker", key, budget, bytes, file);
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
