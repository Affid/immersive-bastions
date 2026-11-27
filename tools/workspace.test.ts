import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { familyVersions, listModulePackages } from "./workspace.ts";

let root: string | undefined;

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

const pkg = async (
  name: string,
  files: Record<string, unknown>,
): Promise<void> => {
  await mkdir(join(root ?? "", "packages", name), { recursive: true });
  for (const [file, content] of Object.entries(files)) {
    await writeFile(
      join(root ?? "", "packages", name, file),
      JSON.stringify(content),
    );
  }
};

describe("listModulePackages", () => {
  it("lists only packages with a module.json", async () => {
    // Arrange
    root = await mkdtemp(join(tmpdir(), "ms-ws-"));
    await pkg("core", {
      "module.json": { id: "immersive-bastions" },
      "package.json": { version: "1.0.0" },
    });
    await pkg("api", { "package.json": { version: "1.0.0" } });

    // Act
    const modules = await listModulePackages(root);

    // Assert
    expect(modules).toEqual([
      {
        dir: join(root, "packages", "core"),
        id: "immersive-bastions",
        version: "1.0.0",
      },
    ]);
  });

  it("finds no packages when there is no packages folder yet", async () => {
    // Arrange: git keeps no empty folders, so a fresh clone has none.
    root = await mkdtemp(join(tmpdir(), "ms-ws-"));

    // Act
    const modules = await listModulePackages(root);

    // Assert
    expect(modules).toEqual([]);
  });

  // A module the checks skip would let `pnpm verify` pass without them.
  it("fails loudly on a module.json without an id", async () => {
    root = await mkdtemp(join(tmpdir(), "ms-ws-"));
    await pkg("odd", {
      "module.json": { title: "no id" },
      "package.json": { version: "1.0.0" },
    });

    await expect(listModulePackages(root)).rejects.toThrow(
      /odd: module\.json has no id/,
    );
  });

  it("fails loudly on a module.json that is not an object", async () => {
    root = await mkdtemp(join(tmpdir(), "ms-ws-"));
    await pkg("odd", {
      "module.json": null,
      "package.json": { version: "1.0.0" },
    });

    await expect(listModulePackages(root)).rejects.toThrow(
      /odd: module\.json has no id/,
    );
  });

  it("fails loudly on a package.json without a version", async () => {
    root = await mkdtemp(join(tmpdir(), "ms-ws-"));
    await pkg("unversioned", {
      "module.json": { id: "immersive-bastions-unversioned" },
      "package.json": { name: "no version" },
    });

    await expect(listModulePackages(root)).rejects.toThrow(
      /unversioned: package\.json has no version/,
    );
  });

  it("fails loudly when packages is a file, not a folder", async () => {
    root = await mkdtemp(join(tmpdir(), "ms-ws-"));
    await writeFile(join(root, "packages"), "");

    await expect(listModulePackages(root)).rejects.toThrow(/ENOTDIR/);
  });

  it("fails loudly when a module.json cannot be read", async () => {
    root = await mkdtemp(join(tmpdir(), "ms-ws-"));
    await mkdir(join(root, "packages", "odd", "module.json"), {
      recursive: true,
    });

    await expect(listModulePackages(root)).rejects.toThrow(/EISDIR/);
  });

  it("fails loudly on a module.json that does not parse", async () => {
    root = await mkdtemp(join(tmpdir(), "ms-ws-"));
    await mkdir(join(root, "packages", "broken"), { recursive: true });
    await writeFile(join(root, "packages", "broken", "module.json"), "{ nope");
    await writeFile(join(root, "packages", "broken", "package.json"), "{}");

    await expect(listModulePackages(root)).rejects.toThrow(/broken/);
  });
});

describe("familyVersions", () => {
  it("maps each module's id to its version, leaving out libraries", async () => {
    // Arrange
    root = await mkdtemp(join(tmpdir(), "ms-ws-"));
    await pkg("core", {
      "module.json": { id: "immersive-bastions" },
      "package.json": { version: "0.2.0" },
    });
    await pkg("mixer", {
      "module.json": { id: "immersive-bastions-mixer" },
      "package.json": { version: "0.1.0" },
    });
    await pkg("api", { "package.json": { version: "0.2.0" } });

    // Act
    const versions = await familyVersions(root);

    // Assert
    expect(versions).toEqual({
      "immersive-bastions": "0.2.0",
      "immersive-bastions-mixer": "0.1.0",
    });
  });
});
