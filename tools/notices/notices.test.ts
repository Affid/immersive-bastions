import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  disallowed,
  isAllowedLicense,
  moduleNotices,
  packageDirs,
  readPackage,
  renderNotices,
  withDependencies,
} from "./notices.ts";

const NM = join("/repo", "node_modules");

describe("packageDirs", () => {
  it("finds plain and scoped packages, innermost node_modules first", () => {
    const ids = [
      join(NM, "audio-lib", "dist", "audio-lib.esm.mjs"),
      join(NM, "audio-lib", "dist", "other.mjs"),
      join(NM, "@audio", "codec", "dist", "index.mjs"),
      join(NM, ".pnpm", "jose@6", "node_modules", "jose", "dist", "a.js"),
      "\0" + join(NM, "tslib", "tslib.es6.mjs") + "?commonjs-proxy",
      join("/repo", "packages", "mixer", "src", "index.ts"),
      join(NM, "lonely"),
    ];

    expect(packageDirs(ids)).toEqual([
      join(NM, ".pnpm", "jose@6", "node_modules", "jose"),
      join(NM, "@audio", "codec"),
      join(NM, "audio-lib"),
      join(NM, "tslib"),
    ]);
  });

  it("reads Windows paths as well, whatever the platform", () => {
    // Vite's module ids use forward slashes; native paths use backslashes.
    const ids = [
      "C:\\repo\\node_modules\\lib\\index.js",
      "C:/repo/node_modules/@s/x/a.js",
    ];

    expect(packageDirs(ids)).toEqual([
      "C:/repo/node_modules/@s/x",
      "C:/repo/node_modules/lib",
    ]);
  });
});

describe("withDependencies", () => {
  it("adds runtime dependencies found above, recursively, once each", async () => {
    // Arrange: root/node_modules/{a, b, @s/c}; a needs b and @s/c; c needs b.
    const root = await mkdtemp(join(tmpdir(), "deps-"));
    const nm = join(root, "node_modules");
    const pkg = async (dir: string, deps: Record<string, string>) => {
      await mkdir(dir, { recursive: true });
      await writeFile(
        join(dir, "package.json"),
        JSON.stringify({ dependencies: deps }),
      );
    };
    await pkg(join(nm, "a"), { b: "1", "@s/c": "1", missing: "1" });
    await pkg(join(nm, "b"), {});
    await pkg(join(nm, "@s", "c"), { b: "1" });

    // Act
    const dirs = await withDependencies([join(nm, "a")]);

    // Assert
    expect(dirs).toEqual([join(nm, "@s", "c"), join(nm, "a"), join(nm, "b")]);
  });
});

describe("readPackage", () => {
  it("reads the name, version, licence and its texts", async () => {
    // Arrange
    const dir = await mkdtemp(join(tmpdir(), "notices-"));
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({ name: "pkg", version: "1.2.3", license: "Apache-2.0" }),
    );
    await writeFile(join(dir, "LICENSE"), "Apache text\n");
    await writeFile(join(dir, "NOTICE.md"), "Notice text");
    await writeFile(join(dir, "README.md"), "not a licence");

    // Act
    const pkg = await readPackage(dir);

    // Assert
    expect(pkg).toEqual({
      name: "pkg",
      version: "1.2.3",
      license: "Apache-2.0",
      texts: ["Apache text", "Notice text"],
    });
  });

  it("marks missing fields", async () => {
    const dir = await mkdtemp(join(tmpdir(), "notices-"));
    await writeFile(join(dir, "package.json"), "{}");

    const pkg = await readPackage(dir);

    expect(pkg).toMatchObject({ version: "?", license: "UNKNOWN", texts: [] });
  });
});

describe("renderNotices", () => {
  const header = "# Third-party notices: x\n\nIntro.\n";

  it("keeps the header alone when nothing is bundled", () => {
    expect(renderNotices(header, [])).toBe(header);
  });

  it("appends each package with its licence texts", () => {
    const out = renderNotices(header, [
      { name: "a", version: "1", license: "MIT", texts: ["MIT text"] },
      { name: "b", version: "2", license: "ISC", texts: [] },
    ]);

    expect(out).toContain("## Bundled packages");
    expect(out).toContain("### a 1 (MIT)\n\n```text\nMIT text\n```");
    expect(out).toContain("### b 2 (ISC)\n\nNo licence file");
  });
});

describe("disallowed", () => {
  it("flags licences outside MIT, ISC, BSD and Apache", () => {
    const pkgs = [
      { name: "ok", version: "1", license: "Apache-2.0", texts: [] },
      { name: "closed", version: "1", license: "SEE LICENSE IN x", texts: [] },
    ];

    expect(disallowed(pkgs).map((p) => p.name)).toEqual(["closed"]);
  });
});

describe("isAllowedLicense", () => {
  it("reads SPDX AND and OR expressions", () => {
    expect(isAllowedLicense("(Apache-2.0 AND BSD-3-Clause)")).toBe(true);
    expect(isAllowedLicense("MIT OR GPL-3.0")).toBe(true);
    expect(isAllowedLicense("MIT AND GPL-3.0")).toBe(false);
    expect(isAllowedLicense("UNKNOWN")).toBe(false);
  });

  it("refuses nested expressions rather than guess them", () => {
    expect(isAllowedLicense("(MIT OR Apache-2.0)")).toBe(true);
    expect(isAllowedLicense("(MIT OR GPL-3.0) AND GPL-3.0")).toBe(false);
    expect(isAllowedLicense("(MIT) AND (ISC)")).toBe(false);
  });
});

describe("moduleNotices", () => {
  /** node_modules with an MIT package and a package of the given licence. */
  async function packages(otherLicense: string): Promise<string> {
    const nm = join(await mkdtemp(join(tmpdir(), "notices-")), "node_modules");
    for (const [name, license] of [
      ["mit-lib", "MIT"],
      ["asset-lib", otherLicense],
    ] as const) {
      await mkdir(join(nm, name), { recursive: true });
      await writeFile(
        join(nm, name, "package.json"),
        JSON.stringify({ name, version: "1.0.0", license }),
      );
      await writeFile(join(nm, name, "LICENSE"), `${license} text`);
    }
    return nm;
  }

  it("lists bundled code and copied assets alike", async () => {
    // Arrange
    const nm = await packages("ISC");
    const files = [
      join(nm, "mit-lib", "index.js"),
      join(nm, "asset-lib", "dist", "decoder.wasm"),
    ];

    // Act
    const notices = await moduleNotices("# Notices\n", files);

    // Assert
    expect(notices).toContain("### asset-lib 1.0.0 (ISC)");
    expect(notices).toContain("### mit-lib 1.0.0 (MIT)");
  });

  it("refuses a copied asset under a licence no module may ship", async () => {
    const nm = await packages("GPL-3.0");

    await expect(
      moduleNotices("# Notices\n", [join(nm, "asset-lib", "x.wasm")]),
    ).rejects.toThrow(/licences no module may ship.*asset-lib \(GPL-3\.0\)/);
  });
});
