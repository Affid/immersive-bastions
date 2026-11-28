import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { build } from "vite";
import { describe, expect, it } from "vitest";
import { foundryModuleConfig } from "./foundry-module.ts";

const ID = "immersive-bastions-fixture";
const BUILD_TIMEOUT_MS = 30_000;

/** Writes each file (relative path to content) under `dir`. */
async function files(
  dir: string,
  contents: Readonly<Record<string, unknown>>,
): Promise<void> {
  for (const [file, content] of Object.entries(contents)) {
    await mkdir(dirname(join(dir, file)), { recursive: true });
    await writeFile(
      join(dir, file),
      typeof content === "string" ? content : JSON.stringify(content),
    );
  }
}

/**
 * A module that bundles `lib` (under `libLicense`), copies a file from
 * `asset-lib` and has a worker, with both packages in its node_modules.
 */
async function fixture(libLicense: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "foundry-module-"));
  await files(dir, {
    "module.json": { id: ID, esmodules: [`${ID}.js`] },
    "package.json": {
      name: "fixture",
      version: "1.2.3",
      immersiveBastions: {
        assets: { "lib/data.bin": "asset-lib/data.bin" },
        workers: { "worker.js": "src/worker.ts" },
      },
    },
    "lang/en.json": { [ID]: {} },
    "THIRD-PARTY-NOTICES.md": "# Third-party notices: fixture\n",
    "src/index.ts": 'import { hello } from "lib";\nexport const x = hello;\n',
    "src/worker.ts": "export const worker = 1;\n",
    "node_modules/lib/package.json": {
      name: "lib",
      version: "2.0.0",
      license: libLicense,
      type: "module",
      main: "index.js",
    },
    "node_modules/lib/index.js": 'export const hello = "hello";\n',
    "node_modules/lib/LICENSE": `${libLicense} text`,
    "node_modules/asset-lib/package.json": {
      name: "asset-lib",
      version: "3.0.0",
      license: "ISC",
      exports: { "./data.bin": "./data.bin" },
    },
    "node_modules/asset-lib/data.bin": "data",
  });
  return dir;
}

const buildModule = (dir: string): Promise<unknown> =>
  build({ ...foundryModuleConfig(dir), configFile: false, logLevel: "silent" });

describe("foundryModuleConfig", () => {
  it(
    "builds the module with its manifest, files and notices",
    async () => {
      // Arrange
      const dir = await fixture("MIT");

      // Act
      await buildModule(dir);

      // Assert
      const dist = (file: string) => readFile(join(dir, "dist", file), "utf8");
      expect(JSON.parse(await dist("module.json"))).toMatchObject({
        id: ID,
        version: "1.2.3",
      });
      expect(await dist(`${ID}.js`)).toContain('"hello"');
      expect(await dist("worker.js")).toContain("worker");
      expect(await dist("lib/data.bin")).toBe("data");
      expect(await dist("lang/en.json")).toBe(JSON.stringify({ [ID]: {} }));
      expect(await dist("LICENSE")).toMatch(/^MIT License/);
      const notices = await dist("THIRD-PARTY-NOTICES.md");
      expect(notices).toContain("### lib 2.0.0 (MIT)");
      expect(notices).toContain("### asset-lib 3.0.0 (ISC)");
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    "keeps the bundle readable and names on-demand chunks [name]-[hash].js",
    async () => {
      // Arrange: the entry loads one module on demand.
      const dir = await fixture("MIT");
      await files(dir, {
        "src/index.ts": 'export const open = () => import("./lazy.ts");\n',
        "src/lazy.ts": "export const lazy = 1;\n",
      });

      // Act
      const options = foundryModuleConfig(dir).build;
      await buildModule(dir);

      // Assert
      expect(options?.minify).toBe(false);
      expect(options?.rolldownOptions?.output).toMatchObject({
        chunkFileNames: "[name]-[hash].js",
      });
      const names = await readdir(join(dir, "dist"));
      expect(names.filter((name) => /^lazy-.*\.js$/.test(name))).toEqual([
        expect.stringMatching(/^lazy-[\w-]{8}\.js$/),
      ]);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    "keeps code the entry shares with an on-demand chunk in the entry",
    async () => {
      // Arrange: the entry and its on-demand chunk both use `shared.ts`.
      const dir = await fixture("MIT");
      await files(dir, {
        "src/index.ts": [
          'import { shared } from "./shared.ts";',
          "console.info(shared);",
          'export const open = () => import("./lazy.ts");',
          "",
        ].join("\n"),
        "src/lazy.ts": [
          'import { shared } from "./shared.ts";',
          "export const lazy = () => shared;",
          "",
        ].join("\n"),
        "src/shared.ts": 'export const shared = "shared";\n',
      });

      // Act
      await buildModule(dir);

      // Assert: no third file for the shared code.
      const names = await readdir(join(dir, "dist"));
      expect(names.filter((name) => name.endsWith(".js")).sort()).toEqual([
        `${ID}.js`,
        expect.stringMatching(/^lazy-[\w-]{8}\.js$/),
        "worker.js",
      ]);
    },
    BUILD_TIMEOUT_MS,
  );

  it(
    "refuses to bundle code under a licence no module may ship",
    async () => {
      const dir = await fixture("GPL-3.0");

      await expect(buildModule(dir)).rejects.toThrow(
        /licences no module may ship.*: lib \(GPL-3\.0\)/,
      );
    },
    BUILD_TIMEOUT_MS,
  );
});
