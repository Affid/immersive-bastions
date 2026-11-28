import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  checkChunkSizes,
  checkEntrySize,
  checkStyleSizes,
  checkWorkerSizes,
  hasScript,
} from "./check.ts";

let dir: string;

async function setup(budget: unknown, entry?: string): Promise<void> {
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({
      version: "1.0.0",
      ...(budget === undefined
        ? {}
        : { immersiveBastions: { entryBudgetBytes: budget } }),
    }),
  );
  if (entry !== undefined) {
    await mkdir(join(dir, "dist"), { recursive: true });
    await writeFile(join(dir, "dist", "immersive-bastions.js"), entry);
  }
}

describe("checkEntrySize", () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ms-size-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("passes an entry within its budget", async () => {
    // Arrange
    await setup(10, "12345");

    // Act
    const result = await checkEntrySize({
      dir,
      id: "immersive-bastions",
      version: "1.0.0",
    });

    // Assert
    expect(result).toEqual({
      id: "immersive-bastions",
      bytes: 5,
      budget: 10,
      problem: undefined,
    });
  });

  it("fails an entry over its budget", async () => {
    await setup(4, "12345");

    const result = await checkEntrySize({
      dir,
      id: "immersive-bastions",
      version: "1.0.0",
    });

    expect(result.problem).toBe("entry is 5 bytes, over its budget of 4");
  });

  it("counts the chunks it imports at load, not those it loads later", async () => {
    // Arrange: 1 + 2 bytes loaded with the entry, 100 later.
    const entry =
      'import { a } from "./shared-1.js";\nimport("./lazy-2.js");\n';
    await setup(1000, entry);
    await writeFile(
      join(dir, "dist", "shared-1.js"),
      'import "./deep-3.js";\n',
    );
    await writeFile(join(dir, "dist", "deep-3.js"), "12");
    await writeFile(join(dir, "dist", "lazy-2.js"), "x".repeat(100));

    // Act
    const result = await checkEntrySize({
      dir,
      id: "immersive-bastions",
      version: "1.0.0",
    });

    // Assert
    expect(result.bytes).toBe(
      entry.length + 'import "./deep-3.js";\n'.length + 2,
    );
  });

  it("counts static imports that share a line, as minified code writes them", async () => {
    // Arrange: three chunks of 1, 2 and 3 bytes, the last one re-exported.
    const entry =
      'import{a}from"./a.js";import{b}from"./b.js";export{c}from"./c.js";';
    await setup(1000, entry);
    await writeFile(join(dir, "dist", "a.js"), "1");
    await writeFile(join(dir, "dist", "b.js"), "22");
    await writeFile(join(dir, "dist", "c.js"), "333");

    // Act
    const result = await checkEntrySize({
      dir,
      id: "immersive-bastions",
      version: "1.0.0",
    });

    // Assert
    expect(result.bytes).toBe(entry.length + 1 + 2 + 3);
  });

  it("follows a ../ path from a chunk in a folder, counting each chunk once", async () => {
    // Arrange: two chunks in a folder both import ../shared.js.
    const entry = 'import "./windows/a.js";\n';
    const a = 'import "./b.js";\nimport "../shared.js";\n';
    const b = 'import "../shared.js";\n';
    await setup(1000, entry);
    await mkdir(join(dir, "dist", "windows"));
    await writeFile(join(dir, "dist", "windows", "a.js"), a);
    await writeFile(join(dir, "dist", "windows", "b.js"), b);
    await writeFile(join(dir, "dist", "shared.js"), "1234");

    // Act
    const result = await checkEntrySize({
      dir,
      id: "immersive-bastions",
      version: "1.0.0",
    });

    // Assert
    expect(result.bytes).toBe(entry.length + a.length + b.length + 4);
  });

  it("has no entry to measure in a module without scripts", async () => {
    await writeFile(
      join(dir, "module.json"),
      JSON.stringify({ id: "immersive-bastions-starter-set" }),
    );
    const mod = { dir, id: "immersive-bastions-starter-set", version: "1.0.0" };

    expect(await hasScript(mod)).toBe(false);
    await writeFile(
      join(dir, "module.json"),
      JSON.stringify({
        id: "immersive-bastions",
        esmodules: ["immersive-bastions.js"],
      }),
    );
    expect(await hasScript(mod)).toBe(true);
  });

  it("requires a budget and a build", async () => {
    await setup(undefined, "x");
    const noBudget = await checkEntrySize({
      dir,
      id: "immersive-bastions",
      version: "1.0.0",
    });
    await setup(10);
    await rm(join(dir, "dist"), { recursive: true, force: true });
    const noBuild = await checkEntrySize({
      dir,
      id: "immersive-bastions",
      version: "1.0.0",
    });

    expect(noBudget.problem).toBe(
      "package.json has no immersiveBastions.entryBudgetBytes",
    );
    expect(noBuild.problem).toBe(
      "dist/immersive-bastions.js not found: build first",
    );
  });
});

describe("checkChunkSizes", () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ms-size-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const mod = (): { dir: string; id: string; version: string } => ({
    dir,
    id: "immersive-bastions",
    version: "1.0.0",
  });

  /** A module with a chunk budget (if given) and these files in `dist/`. */
  async function chunks(
    budget: unknown,
    dist: Readonly<Record<string, string>>,
  ): Promise<void> {
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({
        immersiveBastions: {
          entryBudgetBytes: 100_000,
          ...(budget === undefined ? {} : { chunkBudgetBytes: budget }),
        },
      }),
    );
    await mkdir(join(dir, "dist"), { recursive: true });
    for (const [file, text] of Object.entries(dist))
      await writeFile(join(dir, "dist", file), text);
  }

  it("reports nothing, and needs no budget, for a module without on-demand chunks", async () => {
    // Arrange
    await chunks(undefined, {
      "immersive-bastions.js": 'import "./shared-AbCd1234.js";\n',
      "shared-AbCd1234.js": "1234",
    });

    // Act
    const results = await checkChunkSizes(mod());

    // Assert
    expect(results).toEqual([]);
  });

  it("counts an on-demand chunk with what it imports that the entry doesn't load", async () => {
    // Arrange: the window chunk shares one chunk with the entry, and has
    // one part of its own (4 bytes).
    const windowChunk =
      'import "./shared-AbCd1234.js";\nimport "./part-12345678.js";\n';
    await chunks(1000, {
      "immersive-bastions.js":
        'import "./shared-AbCd1234.js";\nimport("./window-Xy_z-123.js");\n',
      "shared-AbCd1234.js": "x".repeat(500),
      "window-Xy_z-123.js": windowChunk,
      "part-12345678.js": "1234",
    });

    // Act
    const results = await checkChunkSizes(mod());

    // Assert
    expect(results).toEqual([
      {
        id: "immersive-bastions/window",
        bytes: windowChunk.length + 4,
        budget: 1000,
        problem: undefined,
      },
    ]);
  });

  it("follows import() from one chunk to the next, each chunk once", async () => {
    // Arrange: a loads b on demand, and b loads a back.
    await chunks(1000, {
      "immersive-bastions.js": 'import("./a-11111111.js");\n',
      "a-11111111.js": 'import("./b-22222222.js");\n',
      "b-22222222.js": 'import("./a-11111111.js");\n',
    });

    // Act
    const results = await checkChunkSizes(mod());

    // Assert
    expect(results.map((r) => r.id)).toEqual([
      "immersive-bastions/a",
      "immersive-bastions/b",
    ]);
  });

  it("follows import() written in a chunk the entry imports statically", async () => {
    await chunks(1000, {
      "immersive-bastions.js": 'import "./shared-11111111.js";\n',
      "shared-11111111.js": 'import("./lazy-22222222.js");\n',
      "lazy-22222222.js": "12345",
    });

    const results = await checkChunkSizes(mod());

    expect(results).toEqual([
      {
        id: "immersive-bastions/lazy",
        bytes: 5,
        budget: 1000,
        problem: undefined,
      },
    ]);
  });

  it("keeps a chunk's name as it is when it has no hash of Vite's form", async () => {
    await chunks(1000, {
      "immersive-bastions.js":
        'import("./window.js");import("./a-b.js");import("./bastion-window-AbCd1234.js");',
      "window.js": "",
      "a-b.js": "",
      "bastion-window-AbCd1234.js": "",
    });

    const results = await checkChunkSizes(mod());

    expect(results.map((r) => r.id)).toEqual([
      "immersive-bastions/window",
      "immersive-bastions/a-b",
      "immersive-bastions/bastion-window",
    ]);
  });

  it("fails a chunk over its budget, or without one", async () => {
    const files = {
      "immersive-bastions.js": 'import("./window-AbCd1234.js");\n',
      "window-AbCd1234.js": "123456",
    };

    await chunks(5, files);
    const over = await checkChunkSizes(mod());
    await chunks(undefined, files);
    const noBudget = await checkChunkSizes(mod());

    expect(over[0]?.problem).toBe("chunk is 6 bytes, over its budget of 5");
    expect(noBudget[0]?.problem).toBe(
      "package.json has no immersiveBastions.chunkBudgetBytes",
    );
  });

  it("fails an import() target missing from dist", async () => {
    await chunks(1000, {
      "immersive-bastions.js": 'import("./gone-AbCd1234.js");\n',
    });

    const results = await checkChunkSizes(mod());

    expect(results).toEqual([
      {
        id: "immersive-bastions/gone",
        bytes: undefined,
        budget: 1000,
        problem:
          "dist/immersive-bastions.js imports dist/gone-AbCd1234.js, which is missing: build first",
      },
    ]);
  });

  it("fails an import() whose target isn't a literal, since it can't be checked", async () => {
    await chunks(1000, {
      "immersive-bastions.js": 'import "./shared-11111111.js";\n',
      "shared-11111111.js": "const load = (name) => import(name);\n",
    });

    const results = await checkChunkSizes(mod());

    expect(results).toEqual([
      {
        id: "immersive-bastions/shared-11111111.js",
        bytes: undefined,
        budget: 1000,
        problem:
          "dist/shared-11111111.js has import(name), whose target isn't a literal: it can't be checked",
      },
    ]);
  });

  it("stops on a chunk it can't read or parse, rather than counting it as empty", async () => {
    await chunks(1000, {
      "immersive-bastions.js": 'import("./broken-AbCd1234.js");\n',
      "broken-AbCd1234.js": "import {",
    });
    await expect(checkChunkSizes(mod())).rejects.toThrow(
      /broken-AbCd1234\.js could not be read/,
    );

    await chunks(1000, { "immersive-bastions.js": 'import "./folder.js";\n' });
    await mkdir(join(dir, "dist", "folder.js"));
    await expect(checkChunkSizes(mod())).rejects.toThrow(/EISDIR/);
  });

  it("stops on a built file that imports a file outside dist", async () => {
    // Arrange: the outside file exists, so only its place is wrong.
    await chunks(1000, {
      "immersive-bastions.js": 'import("./lazy-AbCd1234.js");\n',
      "lazy-AbCd1234.js": 'import "../outside.js";\n',
    });
    await writeFile(join(dir, "outside.js"), "export {};\n");

    // Act and assert
    await expect(checkChunkSizes(mod())).rejects.toThrow(
      /outside\.js is outside dist/,
    );
  });

  it("has no chunks to check before the build", async () => {
    await chunks(1000, {});

    expect(await checkChunkSizes(mod())).toEqual([]);
  });
});

describe("checkStyleSizes", () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ms-size-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const mod = (): { dir: string; id: string; version: string } => ({
    dir,
    id: "immersive-bastions-mixer",
    version: "1.0.0",
  });

  async function styles(
    budget: unknown,
    css?: string,
    file = "immersive-bastions-mixer.css",
  ): Promise<void> {
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({
        ...(budget === undefined
          ? {}
          : { immersiveBastions: { styleBudgetBytes: budget } }),
      }),
    );
    if (css === undefined) return;
    await mkdir(join(dir, "dist"), { recursive: true });
    await writeFile(join(dir, "dist", file), css);
  }

  it("skips a module without styles", async () => {
    await styles(10);

    expect(await checkStyleSizes(mod())).toEqual([]);
  });

  it("passes styles within their budget and fails those over it", async () => {
    await styles(4, "a{}");
    expect((await checkStyleSizes(mod()))[0]?.problem).toBeUndefined();

    await styles(2, "a{}");
    expect((await checkStyleSizes(mod()))[0]?.problem).toMatch(
      /over their budget of 2/,
    );
  });

  it("checks another stylesheet, copied from public/", async () => {
    await styles(2, "a{color:red}", "meters.css");

    const [result] = await checkStyleSizes(mod());

    expect(result?.id).toBe("immersive-bastions-mixer/meters.css");
    expect(result?.problem).toMatch(/over their budget of 2/);
  });

  it("fails styles without a budget", async () => {
    await styles(undefined, "a{}");

    expect((await checkStyleSizes(mod()))[0]?.problem).toMatch(
      /styleBudgetBytes/,
    );
  });
});

describe("checkWorkerSizes", () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ms-size-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const mod = (): { dir: string; id: string; version: string } => ({
    dir,
    id: "immersive-bastions-stems",
    version: "1.0.0",
  });

  async function worker(budget: unknown): Promise<void> {
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({
        immersiveBastions: {
          workers: { "worker.js": "src/worker/main.ts" },
          ...(budget === undefined ? {} : { workerBudgetBytes: budget }),
        },
      }),
    );
    await mkdir(join(dir, "src", "worker"), { recursive: true });
    await writeFile(join(dir, "src", "worker", "main.ts"), "");
    await mkdir(join(dir, "dist"), { recursive: true });
    await writeFile(join(dir, "dist", "worker.js"), 'import "./p-1.js";\n');
    await writeFile(join(dir, "dist", "p-1.js"), "1234");
  }

  it("checks each worker with what it imports against the workers' budget", async () => {
    await worker(100);

    expect(await checkWorkerSizes(mod())).toEqual([
      {
        id: "immersive-bastions-stems/worker.js",
        bytes: 'import "./p-1.js";\n'.length + 4,
        budget: 100,
        problem: undefined,
      },
    ]);
  });

  it("fails a worker over its budget, or without one", async () => {
    await worker(5);
    expect((await checkWorkerSizes(mod()))[0]?.problem).toMatch(
      /over its budget of 5/,
    );

    await worker(undefined);
    expect((await checkWorkerSizes(mod()))[0]?.problem).toMatch(
      /workerBudgetBytes/,
    );
  });

  it("has nothing to check in a module without workers", async () => {
    await writeFile(join(dir, "package.json"), JSON.stringify({}));

    expect(await checkWorkerSizes(mod())).toEqual([]);
  });
});
