import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkClassNames, classNames } from "./class-names.ts";

describe("classNames", () => {
  it("names declared classes and named class expressions", () => {
    const text = [
      "export class UndoStopped extends Error {}",
      "export const make = (Base: typeof Object) =>",
      "  class ImmersiveBastionsBastion extends Base {};",
      "function dialog(Base: typeof Object) {",
      "  class QueueOrderDialog extends Base {}",
      "  return QueueOrderDialog;",
      "}",
    ].join("\n");

    expect(classNames("a.ts", text).toSorted()).toEqual([
      "ImmersiveBastionsBastion",
      "QueueOrderDialog",
      "UndoStopped",
    ]);
  });

  it("names a class by the variable it is written to, as a minifier writes it", () => {
    const text = "var DrawState=class{drawn=!1},x=class extends Error{};";

    expect(classNames("a.js", text)).toEqual(["DrawState", "x"]);
  });

  it("leaves out the word class in comments and strings, and unnamed classes", () => {
    const text = [
      "/** Foundry's class is there once it loads. */",
      'const label = "class Hidden";',
      "export const make = () => class {};",
    ].join("\n");

    expect(classNames("a.ts", text)).toEqual([]);
  });

  it("throws for a file that doesn't parse", () => {
    expect(() => classNames("a.js", "class {")).toThrow(
      /a\.js could not be read/,
    );
  });
});

describe("checkClassNames", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ib-class-names-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /** Writes each file (relative path to content) under the module folder. */
  async function files(contents: Readonly<Record<string, string>>) {
    for (const [file, content] of Object.entries(contents)) {
      await mkdir(dirname(join(dir, file)), { recursive: true });
      await writeFile(join(dir, file), content);
    }
  }

  const mod = () => ({ dir, id: "immersive-bastions", version: "1.0.0" });

  it("passes when every class of the source keeps its name in dist", async () => {
    // Arrange: one class in a nested folder, one in a chunk.
    await files({
      "src/index.ts": "export class Alpha {}\n",
      "src/foundry/window.ts":
        "export const make = (B: typeof Object) => class Beta extends B {};\n",
      "src/types.d.ts": "declare class Ambient {}\n",
      "dist/immersive-bastions.js": "var Alpha=class{};\n",
      "dist/window-AbCd1234.js": "export const m=e=>class Beta extends e{};\n",
      "dist/immersive-bastions.css": ".a{}\n",
    });

    // Act
    const result = await checkClassNames(mod());

    // Assert
    expect(result).toEqual({
      id: "immersive-bastions",
      kept: 2,
      problem: undefined,
    });
  });

  it("fails naming each class the build no longer names", async () => {
    await files({
      "src/index.ts":
        "export class Alpha {}\nexport const b = () => class Beta {};\n",
      "dist/immersive-bastions.js":
        "var e=class{};export const b=()=>class{};\n",
    });

    const result = await checkClassNames(mod());

    expect(result).toEqual({
      id: "immersive-bastions",
      kept: 0,
      problem:
        "class names lost in dist: Alpha, Beta (Foundry builds hook names from them)",
    });
  });

  it("counts each class: one lost fails though another of its name is kept", async () => {
    // Arrange: two classes named Room in the source, one left in dist.
    await files({
      "src/presets.ts": "export class Room {}\n",
      "src/storage.ts": "export const make = () => class Room {};\n",
      "dist/immersive-bastions.js":
        "var Room=class{};export const m=()=>class{};\n",
    });

    // Act
    const result = await checkClassNames(mod());

    // Assert
    expect(result).toEqual({
      id: "immersive-bastions",
      kept: 1,
      problem:
        "class names lost in dist: Room (Foundry builds hook names from them)",
    });
  });

  it("fails when the source has no class, as the check would guard nothing", async () => {
    await files({
      "src/index.ts": "export const x = 1;\n",
      "dist/immersive-bastions.js": "export const x=1;\n",
    });

    const result = await checkClassNames(mod());

    expect(result.problem).toBe(
      "no class found in src: the check would guard nothing",
    );
  });

  it("fails when the module isn't built", async () => {
    await files({ "src/index.ts": "export class Alpha {}\n" });

    const result = await checkClassNames(mod());

    expect(result.problem).toBe("dist not found: build first");
  });
});
