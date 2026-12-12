import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Plugin, UserConfig } from "vite";
import { readAssets } from "../assets/assets.ts";
import { readWorkers } from "../assets/workers.ts";
import { moduleNotices } from "../notices/notices.ts";
import { distManifest } from "../release/manifest.ts";
import { familyVersions, ROOT } from "../workspace.ts";

/** Minify's names to keep: every class's, no function's. */
const KEEP_CLASS_NAMES = { function: false, class: true } as const;

const readJson = (path: string): Record<string, unknown> =>
  JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;

/** A JSON file written on one line; throws, naming it, if it isn't JSON. */
function oneLine(path: string): string {
  try {
    return JSON.stringify(JSON.parse(readFileSync(path, "utf8")));
  } catch (error) {
    const name = `lang/${basename(path)}`;
    throw new Error(`${name} is not valid JSON`, { cause: error });
  }
}

/**
 * Emits what Foundry needs next to the bundle: `module.json` with the
 * package version, the language files (JSON), the licence and the notices.
 */
function foundryFiles(packageDir: string, version: string): Plugin {
  return {
    name: "immersive-bastions:foundry-files",
    async generateBundle(_options, bundle) {
      const source = readJson(join(packageDir, "module.json"));
      const emit = (fileName: string, text: string): void => {
        this.emitFile({ type: "asset", fileName, source: text });
      };
      emit(
        "module.json",
        `${JSON.stringify(distManifest(source, version, await familyVersions()), null, 2)}\n`,
      );
      // Each language file on one line: every client loads it at startup.
      const langs = readdirSync(join(packageDir, "lang"));
      for (const name of langs.filter((file) => file.endsWith(".json")))
        emit(`lang/${name}`, oneLine(join(packageDir, "lang", name)));
      emit("LICENSE", readFileSync(join(ROOT, "LICENSE"), "utf8"));
      const moduleIds = Object.values(bundle).flatMap((output) =>
        output.type === "chunk" ? Object.keys(output.modules) : [],
      );
      const copied = readAssets(packageDir).values();
      const header = readFileSync(
        join(packageDir, "THIRD-PARTY-NOTICES.md"),
        "utf8",
      );
      emit(
        "THIRD-PARTY-NOTICES.md",
        await moduleNotices(header, [...moduleIds, ...copied]),
      );
    },
  };
}

/** Copies the files listed in `immersiveBastions.assets` from their packages. */
function packageAssets(packageDir: string): Plugin {
  return {
    name: "immersive-bastions:package-assets",
    generateBundle() {
      for (const [fileName, file] of readAssets(packageDir))
        this.emitFile({ type: "asset", fileName, source: readFileSync(file) });
    },
  };
}

/** Vite config for a package that builds into a Foundry module in `dist/`. */
export function foundryModuleConfig(packageDir: string): UserConfig {
  const manifest = readJson(join(packageDir, "module.json"));
  const pkg = readJson(join(packageDir, "package.json"));
  const id = manifest.id;
  const version = pkg.version;
  if (typeof id !== "string" || typeof version !== "string") {
    throw new Error(
      `${packageDir}: module.json needs an id and package.json a version`,
    );
  }
  return {
    root: packageDir,
    // Files Foundry serves as they are (worklets, models) go in `public/`,
    // copied to `dist/`.
    publicDir: join(packageDir, "public"),
    build: {
      outDir: "dist",
      emptyOutDir: true,
      sourcemap: true,
      target: "es2023",
      // Minified, keeping class names: Foundry builds hook names from
      // them (`renderImmersiveBastionsBastion`), and the size check's
      // `checkClassNames` fails if one is lost. Both `compress` and
      // `mangle` must keep them. Function names nothing reads go short;
      // the source maps show the source (docs/PLAN.md 4.8).
      minify: "oxc",
      // The stylesheet minified for Foundry v14's browsers
      // (`client-issues.mjs`), which all read CSS nesting: at Vite's
      // default target lightningcss flattens the nesting and the file grows.
      cssMinify: "lightningcss",
      cssTarget: ["chrome146", "firefox138", "safari18.4"],
      // Doc comments stay in the source maps' sources; licences and
      // bundler annotations stay in the code.
      rolldownOptions: {
        // No `// src/...` comment before each file's code.
        experimental: { attachDebugInfo: "none" },
        // The entry exports nothing of its own, so it may export what it
        // shares with an on-demand chunk; otherwise Rolldown moves that
        // code into an extra file, loaded at startup all the same. Code
        // the entry shares with several chunks still gets such a file,
        // which the size check counts with the entry.
        preserveEntrySignatures: "allow-extension",
        output: {
          comments: { legal: true, annotation: true, jsdoc: false },
          minify: {
            compress: { keepNames: KEEP_CLASS_NAMES },
            mangle: { keepNames: KEEP_CLASS_NAMES },
            codegen: { removeWhitespace: true },
          },
          // Hashed: a window chunk changed under an open page fails to
          // load, cleanly, instead of running against an old entry.
          chunkFileNames: "[name]-[hash].js",
        },
      },
      lib: {
        // The module's entry, and its workers (`immersiveBastions.workers`) as
        // entries of their own, fetched by the browser only when started.
        entry: {
          [id]: join(packageDir, "src/index.ts"),
          ...Object.fromEntries(
            readWorkers(packageDir).map((w) => [w.name, w.source]),
          ),
        },
        formats: ["es"],
        fileName: (_format, entryName) => `${entryName}.js`,
        // A UI module's styles, listed in its module.json.
        cssFileName: id,
      },
    },
    plugins: [foundryFiles(packageDir, version), packageAssets(packageDir)],
  };
}
