import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readAssets } from "./assets.ts";

/** A module package with one dependency that exports `./model.wasm`. */
async function modulePackage(assets: unknown): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "assets-"));
  const dep = join(dir, "node_modules", "@scope", "models");
  await mkdir(join(dep, "dist"), { recursive: true });
  await writeFile(
    join(dep, "package.json"),
    JSON.stringify({
      name: "@scope/models",
      exports: {
        "./model.wasm": "./dist/model.wasm",
        "./worklet.js": { types: "./dist/w.d.ts", default: "./dist/w.js" },
      },
    }),
  );
  await writeFile(join(dep, "dist", "model.wasm"), "wasm");
  await writeFile(join(dep, "dist", "w.js"), "worklet");
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({ name: "m", immersiveBastions: { assets } }),
  );
  return dir;
}

describe("readAssets", () => {
  it("resolves each published path to the package's exported file", async () => {
    const dir = await modulePackage({
      "models/model.wasm": "@scope/models/model.wasm",
      "models/worklet.js": "@scope/models/worklet.js",
    });

    const assets = readAssets(dir);

    const dist = realpathSync(join(dir, "node_modules", "@scope", "models"));
    expect([...assets]).toEqual([
      ["models/model.wasm", join(dist, "dist", "model.wasm")],
      ["models/worklet.js", join(dist, "dist", "w.js")],
    ]);
  });

  it("has none for a package that declares none", async () => {
    const dir = await mkdtemp(join(tmpdir(), "assets-"));
    await writeFile(join(dir, "package.json"), JSON.stringify({ name: "m" }));

    expect(readAssets(dir).size).toBe(0);
  });

  it.each(["../escape.wasm", "/abs.wasm", "a/../b.wasm", "a//b.wasm", ""])(
    "refuses the published path %j",
    async (path) => {
      const dir = await modulePackage({ [path]: "@scope/models/model.wasm" });

      expect(() => readAssets(dir)).toThrow(/published path/);
    },
  );

  it.each([
    "./local.wasm",
    "/abs/model.wasm",
    "@scope/models/../x",
    "@scope/models",
  ])("refuses the source %j: only a file a package exports", async (source) => {
    const dir = await modulePackage({ "models/x.wasm": source });

    expect(() => readAssets(dir)).toThrow(/package export/);
  });

  it("says which export it can't find", async () => {
    const dir = await modulePackage({
      "models/x.wasm": "@scope/models/none.wasm",
    });

    expect(() => readAssets(dir)).toThrow(/@scope\/models\/none\.wasm/);
  });

  it("refuses a map that isn't an object of strings", async () => {
    const dir = await modulePackage({ "models/x.wasm": 3 });

    expect(() => readAssets(dir)).toThrow(/immersiveBastions\.assets/);
  });

  // The build copies what it resolves into a module anyone may download.
  describe("copies only regular files inside node_modules", () => {
    /** Adds an export `./<name>` of `@scope/models` for `dist/<name>`. */
    async function addExport(dir: string, name: string): Promise<string> {
      const dep = join(dir, "node_modules", "@scope", "models");
      const pkgFile = join(dep, "package.json");
      const pkg = JSON.parse(await readFile(pkgFile, "utf8")) as {
        exports: Record<string, unknown>;
      };
      await writeFile(
        pkgFile,
        JSON.stringify({
          ...pkg,
          exports: { ...pkg.exports, [`./${name}`]: `./dist/${name}` },
        }),
      );
      return join(dep, "dist", name);
    }

    it("refuses a built-in module name", async () => {
      // require.resolve returns built-in names as they are.
      const dir = await modulePackage({ "models/x.js": "fs/promises" });

      expect(() => readAssets(dir)).toThrow(
        /"fs\/promises" is not a regular file inside node_modules/,
      );
    });

    it("refuses an export that links to a file outside node_modules", async () => {
      // Arrange
      const dir = await modulePackage({
        "x.wasm": "@scope/models/link.wasm",
      });
      await writeFile(join(dir, "secret.txt"), "secret");
      await symlink(join(dir, "secret.txt"), await addExport(dir, "link.wasm"));

      // Act, assert
      expect(() => readAssets(dir)).toThrow(
        /not a regular file inside node_modules/,
      );
    });

    it("refuses the module's own files, reached by its own name", async () => {
      // A package may import itself by name through its exports.
      const dir = await mkdtemp(join(tmpdir(), "assets-"));
      await writeFile(join(dir, "own.txt"), "own");
      await writeFile(
        join(dir, "package.json"),
        JSON.stringify({
          name: "m",
          exports: { "./own.txt": "./own.txt" },
          immersiveBastions: { assets: { "own.txt": "m/own.txt" } },
        }),
      );

      expect(() => readAssets(dir)).toThrow(
        /not a regular file inside node_modules/,
      );
    });

    it.skipIf(process.platform === "win32")(
      "refuses an export that is not a regular file",
      async () => {
        // Arrange: reading a FIFO would hang the build.
        const dir = await modulePackage({
          "x.wasm": "@scope/models/pipe",
        });
        const pipe = await addExport(dir, "pipe");
        execFileSync("mkfifo", [pipe]);

        // Act, assert
        expect(() => readAssets(dir)).toThrow(
          /not a regular file inside node_modules/,
        );
      },
    );
  });
});
