import { readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute, join, sep } from "node:path";

/**
 * Files a module serves as they are (worklets, WASM, models) that come
 * from an npm package rather than its own `public/`: listed in its
 * package.json as `immersiveBastions.assets`, published path → package export,
 * e.g. `"worklets/decoder.wasm": "some-decoder/dist/decoder.wasm"`.
 * The build copies them into `dist/` and the test harness serves them, so
 * nothing is vendored ("Licensing" in docs/LESSONS-FROM-MODULAR-AV.md).
 * Published path → absolute source file.
 */
export type AssetMap = ReadonlyMap<string, string>;

/** Segments of letters, digits, `_`, `-` and `.`, never `.` or `..`. */
export const isSafePath = (path: string): boolean =>
  path.length > 0 &&
  path.split("/").every((s) => /^[\w.-]+$/.test(s) && s !== "." && s !== "..");

/** A bare specifier with a subpath: `name/file` or `@scope/name/file`. */
const isPackageExport = (source: string): boolean => {
  if (!isSafePath(source.replace(/^@/, ""))) return false;
  const parts = source.split("/");
  return parts.length > (source.startsWith("@") ? 2 : 1);
};

function readMap(packageDir: string): Readonly<Record<string, string>> {
  const pkg = JSON.parse(
    readFileSync(join(packageDir, "package.json"), "utf8"),
  ) as { immersiveBastions?: { assets?: unknown } };
  const assets = pkg.immersiveBastions?.assets;
  if (assets === undefined) return {};
  const valid =
    typeof assets === "object" &&
    assets !== null &&
    !Array.isArray(assets) &&
    Object.values(assets).every((v) => typeof v === "string");
  if (!valid)
    throw new Error(
      `${packageDir}: immersiveBastions.assets must map published paths to package exports`,
    );
  return assets as Readonly<Record<string, string>>;
}

/**
 * The real path of what `source` resolves to, which must be a regular
 * file inside a `node_modules` folder: `require.resolve` also returns
 * built-in names (`fs/promises`) and the package's own files (by its own
 * name), and follows links to anywhere.
 */
function resolveFile(
  require: NodeJS.Require,
  packageDir: string,
  source: string,
): string {
  let resolved: string;
  try {
    resolved = require.resolve(source);
  } catch (error: unknown) {
    throw new Error(`${packageDir}: cannot resolve ${source}`, {
      cause: error,
    });
  }
  const real = isAbsolute(resolved) ? realpathSync(resolved) : undefined;
  if (
    real === undefined ||
    !real.split(sep).includes("node_modules") ||
    !statSync(real).isFile()
  )
    throw new Error(
      `${packageDir}: ${JSON.stringify(source)} is not a regular file inside node_modules`,
    );
  return real;
}

export function readAssets(packageDir: string): AssetMap {
  const require = createRequire(join(packageDir, "package.json"));
  const entries = Object.entries(readMap(packageDir)).map(([path, source]) => {
    if (!isSafePath(path))
      throw new Error(
        `${packageDir}: unsafe published path ${JSON.stringify(path)}`,
      );
    if (!isPackageExport(source))
      throw new Error(
        `${packageDir}: ${JSON.stringify(source)} is not a package export`,
      );
    return [path, resolveFile(require, packageDir, source)] as const;
  });
  return new Map(entries);
}
