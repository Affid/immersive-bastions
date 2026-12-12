import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseSync } from "vite";
import type { ModulePackage } from "../workspace.ts";

/**
 * The build minifies, keeping class names: Foundry builds hook names from
 * them (`renderImmersiveBastionsBastion`), so a bundler update that drops
 * one would break those hooks silently. This check fails when a class the
 * source names has no class of that name in `dist` (docs/PLAN.md 4.8).
 * It reads the shapes the source and the minifier write: a named class
 * declaration or expression, and an unnamed class given to a variable
 * (`var DrawState=class{}`). A class named only by a property or an
 * assignment (`static Foo = class {}`, `x = class {}`) is not seen.
 */
export interface ClassNamesResult {
  readonly id: string;
  /** How many of the source's class names the built files still have. */
  readonly kept: number;
  readonly problem: string | undefined;
}

type Node = Readonly<Record<string, unknown>>;

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null;

const identifierName = (value: unknown): string | undefined =>
  isNode(value) && value.type === "Identifier" && typeof value.name === "string"
    ? value.name
    : undefined;

type ClassNode = Node & {
  readonly type: "ClassDeclaration" | "ClassExpression";
};

const isClass = (value: unknown): value is ClassNode =>
  isNode(value) &&
  (value.type === "ClassDeclaration" || value.type === "ClassExpression");

/**
 * The name a class gets at runtime from this node: its own, or for an
 * unnamed class written to a variable (`var DrawState=class{}`, as the
 * minifier writes a declaration), the variable's.
 */
function nameAt(node: Node): string | undefined {
  if (isClass(node)) return identifierName(node.id);
  const { init } = node;
  if (node.type === "VariableDeclarator" && isClass(init))
    return init.id == null ? identifierName(node.id) : undefined;
  return undefined;
}

function namesIn(value: unknown): readonly string[] {
  if (Array.isArray(value)) return value.flatMap(namesIn);
  if (!isNode(value)) return [];
  const own = nameAt(value);
  return [
    ...(own === undefined ? [] : [own]),
    ...Object.values(value).flatMap(namesIn),
  ];
}

/** The names of the classes in `text`, the contents of `file`; throws if it doesn't parse. */
export function classNames(file: string, text: string): readonly string[] {
  const { program, errors } = parseSync(file, text, {
    lang: file.endsWith(".ts") ? "ts" : "js",
    sourceType: "module",
  });
  const [error] = errors;
  if (error !== undefined)
    throw new Error(`${file} could not be read: ${error.message}`);
  return namesIn(program.body);
}

/** Every file under `dir` whose name passes `keep`; undefined if `dir` isn't there. */
async function filesUnder(
  dir: string,
  keep: (name: string) => boolean,
): Promise<readonly string[] | undefined> {
  const names = await readdir(dir, { recursive: true }).catch(
    (error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return undefined;
      throw error;
    },
  );
  return names?.filter(keep).map((name) => join(dir, name));
}

/** How many classes of each name these files have. */
async function namesInFiles(
  files: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  const names = await Promise.all(
    files.map(async (file) => classNames(file, await readFile(file, "utf8"))),
  );
  return names
    .flat()
    .reduce(
      (counts, name) => new Map(counts).set(name, (counts.get(name) ?? 0) + 1),
      new Map<string, number>(),
    );
}

/**
 * Whether each class the module's source names keeps its name in `dist`,
 * counted per name, so a class lost while another of its name stays fails.
 */
export async function checkClassNames(
  mod: ModulePackage,
): Promise<ClassNamesResult> {
  const built = await filesUnder(join(mod.dir, "dist"), (name) =>
    name.endsWith(".js"),
  );
  if (built === undefined)
    return { id: mod.id, kept: 0, problem: "dist not found: build first" };
  const source = await filesUnder(
    join(mod.dir, "src"),
    (name) => name.endsWith(".ts") && !name.endsWith(".d.ts"),
  );
  const wanted = await namesInFiles(source ?? []);
  if (wanted.size === 0) {
    const problem = "no class found in src: the check would guard nothing";
    return { id: mod.id, kept: 0, problem };
  }
  const found = await namesInFiles(built);
  const keptOf = ([name, count]: [string, number]): number =>
    Math.min(count, found.get(name) ?? 0);
  const entries = [...wanted];
  const lost = entries
    .filter((entry) => keptOf(entry) < entry[1])
    .map(([name]) => name)
    .sort();
  const kept = entries.reduce((sum, entry) => sum + keptOf(entry), 0);
  const problem =
    lost.length === 0
      ? undefined
      : `class names lost in dist: ${lost.join(", ")} (Foundry builds hook names from them)`;
  return { id: mod.id, kept, problem };
}
