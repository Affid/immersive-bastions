import { realpathSync } from "node:fs";
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { readWorkers } from "./workers.ts";

/** A module package with the given files (relative path to content). */
async function modulePackage(
  workers: unknown,
  files: Readonly<Record<string, string>> = {},
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "workers-"));
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({ name: "m", immersiveBastions: { workers } }),
  );
  for (const [file, content] of Object.entries(files)) {
    await mkdir(dirname(join(dir, file)), { recursive: true });
    await writeFile(join(dir, file), content);
  }
  return dir;
}

describe("readWorkers", () => {
  it("maps each published script to its source, by entry name", async () => {
    const dir = await modulePackage(
      { "worker.js": "src/worker/main.ts" },
      { "src/worker/main.ts": "" },
    );

    expect(readWorkers(dir)).toEqual([
      {
        name: "worker",
        path: "worker.js",
        source: join(realpathSync(dir), "src", "worker", "main.ts"),
      },
    ]);
  });

  it("has none for a package that declares none", async () => {
    const dir = await mkdtemp(join(tmpdir(), "workers-"));
    await writeFile(join(dir, "package.json"), JSON.stringify({ name: "m" }));

    expect(readWorkers(dir)).toEqual([]);
  });

  it.each([
    [{ "../w.js": "src/w.ts" }, /published path/],
    [{ "w.mjs": "src/w.ts" }, /\.js/],
    [{ "w.js": "../outside.ts" }, /src\//],
    [{ "w.js": "test/w.ts" }, /src\//],
    [{ "w.js": 3 }, /immersiveBastions\.workers/],
  ])("refuses %j", async (workers, error) => {
    const dir = await modulePackage(workers, { "src/w.ts": "" });

    expect(() => readWorkers(dir)).toThrow(error);
  });

  // The build bundles the source into a module anyone may download.
  describe("bundles only files inside the package's src/", () => {
    it("refuses a source that links to a file outside src/", async () => {
      // Arrange
      const dir = await modulePackage(
        { "w.js": "src/w.ts" },
        { "secret.ts": "secret", "src/.keep": "" },
      );
      await symlink(join(dir, "secret.ts"), join(dir, "src", "w.ts"));

      // Act, assert
      expect(() => readWorkers(dir)).toThrow(
        /src\/w\.ts must be a file inside src\//,
      );
    });

    it("refuses a src/ folder that links outside the package", async () => {
      // Arrange
      const outside = await mkdtemp(join(tmpdir(), "outside-"));
      await writeFile(join(outside, "w.ts"), "secret");
      const dir = await modulePackage({ "w.js": "src/w.ts" });
      await symlink(outside, join(dir, "src"));

      // Act, assert
      expect(() => readWorkers(dir)).toThrow(/must be a file inside src\//);
    });

    it("refuses a source that is a folder", async () => {
      const dir = await modulePackage(
        { "w.js": "src/w" },
        { "src/w/main.ts": "" },
      );

      expect(() => readWorkers(dir)).toThrow(/must be a file inside src\//);
    });

    it("says which source it can't find", async () => {
      const dir = await modulePackage(
        { "w.js": "src/none.ts" },
        { "src/.keep": "" },
      );

      expect(() => readWorkers(dir)).toThrow(/cannot find src\/none\.ts/);
    });

    it("passes on other errors as they are, such as a link loop", async () => {
      const dir = await modulePackage(
        { "w.js": "src/w.ts" },
        { "src/.keep": "" },
      );
      await symlink(join(dir, "src", "w.ts"), join(dir, "src", "w.ts"));

      expect(() => readWorkers(dir)).toThrow(/ELOOP/);
    });
  });
});
