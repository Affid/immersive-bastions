import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..");

export interface ModulePackage {
  /** Absolute path of the package directory. */
  readonly dir: string;
  /** The Foundry package id from `module.json`. */
  readonly id: string;
  readonly version: string;
}

const isMissing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/** A field of parsed JSON; undefined when the JSON isn't an object. */
const field = (json: unknown, key: string): unknown =>
  typeof json === "object" && json !== null
    ? (json as Readonly<Record<string, unknown>>)[key]
    : undefined;

/** The text of `module.json`; undefined for a package without one. */
async function readManifestText(dir: string): Promise<string | undefined> {
  try {
    return await readFile(join(dir, "module.json"), "utf8");
  } catch (error: unknown) {
    if (isMissing(error)) return undefined; // a library, not a Foundry module
    throw error;
  }
}

async function parseManifests(
  dir: string,
  manifestText: string,
): Promise<{ readonly manifest: unknown; readonly pkg: unknown }> {
  try {
    const pkgText = await readFile(join(dir, "package.json"), "utf8");
    return {
      manifest: JSON.parse(manifestText) as unknown,
      pkg: JSON.parse(pkgText) as unknown,
    };
  } catch (error: unknown) {
    throw new Error(`${dir}: cannot read module.json or package.json`, {
      cause: error,
    });
  }
}

/**
 * The package as a Foundry module, or none when it has no `module.json`.
 * A module without an id or a version fails: the checks would skip it.
 */
async function readModule(dir: string): Promise<readonly ModulePackage[]> {
  const manifestText = await readManifestText(dir);
  if (manifestText === undefined) return [];
  const { manifest, pkg } = await parseManifests(dir, manifestText);
  const id = field(manifest, "id");
  const version = field(pkg, "version");
  if (typeof id !== "string") throw new Error(`${dir}: module.json has no id`);
  if (typeof version !== "string")
    throw new Error(`${dir}: package.json has no version`);
  return [{ dir, id, version }];
}

/** The folders in `packages/`; none while it doesn't exist yet. */
async function packageNames(root: string): Promise<readonly string[]> {
  try {
    return (await readdir(join(root, "packages"))).toSorted();
  } catch (error: unknown) {
    if (isMissing(error)) return []; // git keeps no empty folders
    throw error;
  }
}

/** Workspace packages that are Foundry modules (have a `module.json`). */
export async function listModulePackages(
  root = ROOT,
): Promise<readonly ModulePackage[]> {
  const names = await packageNames(root);
  const found = await Promise.all(
    names.map((name) => readModule(join(root, "packages", name))),
  );
  return found.flat();
}

/** Each module's version in the workspace, by module id. */
export async function familyVersions(
  root = ROOT,
): Promise<Readonly<Record<string, string>>> {
  const modules = await listModulePackages(root);
  return Object.fromEntries(modules.map((m) => [m.id, m.version]));
}
