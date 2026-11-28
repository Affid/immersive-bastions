import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readImports } from "./imports.ts";

const DIST = join("/module", "dist");
const FILE = join(DIST, "chunk.js");
const at = (name: string): string => join(DIST, name);

describe("readImports", () => {
  it("reads several imports and a re-export on one line, as minified code writes them", () => {
    // Arrange
    const text =
      'import{a}from"./x.js";import{b}from"./y.js";export{c}from"./z.js"';

    // Act
    const imports = readImports(FILE, text);

    // Assert
    expect(imports.staticFiles).toEqual([at("x.js"), at("y.js"), at("z.js")]);
    expect(imports.dynamicFiles).toEqual([]);
  });

  it("counts an import for its side effects and an export of everything", () => {
    const imports = readImports(
      FILE,
      'import"./side.js";export*from"./all.js";',
    );

    expect(imports.staticFiles).toEqual([at("side.js"), at("all.js")]);
  });

  it("resolves a ../ path against the importing file's folder", () => {
    const imports = readImports(
      join(DIST, "windows", "a.js"),
      'import "../b.js";\nimport("../c.js");\n',
    );

    expect(imports.staticFiles).toEqual([at("b.js")]);
    expect(imports.dynamicFiles).toEqual([at("c.js")]);
  });

  it("lists a file imported twice once", () => {
    const imports = readImports(
      FILE,
      'import{a}from"./x.js";import{b}from"./x.js";',
    );

    expect(imports.staticFiles).toEqual([at("x.js")]);
  });

  it("ignores bare specifiers", () => {
    const imports = readImports(
      FILE,
      'import { a } from "lib";\nexport * from "other";\nimport("lazy-lib");\n',
    );

    expect(imports).toEqual({
      staticFiles: [],
      dynamicFiles: [],
      nonLiteralImports: [],
    });
  });

  it("does not count a string or a comment that merely looks like an import", () => {
    const text = [
      "const s = 'import x from \"./fake.js\"';",
      '// import "./commented.js";',
      'const t = `import("./later.js")`;',
    ].join("\n");

    const imports = readImports(FILE, text);

    expect(imports).toEqual({
      staticFiles: [],
      dynamicFiles: [],
      nonLiteralImports: [],
    });
  });

  it("reads dynamic imports written with quotes and with a template literal", () => {
    const imports = readImports(
      FILE,
      "import(\"./a.js\");import('./b.js');import(`./c.js`);",
    );

    expect(imports.dynamicFiles).toEqual([at("a.js"), at("b.js"), at("c.js")]);
    expect(imports.staticFiles).toEqual([]);
    expect(imports.nonLiteralImports).toEqual([]);
  });

  it("reports a dynamic import whose target isn't a literal", () => {
    const imports = readImports(
      FILE,
      'import(name);import(`./${part}.js`);import("./a" + ".js");',
    );

    expect(imports.nonLiteralImports).toEqual([
      "name",
      "`./${part}.js`",
      '"./a" + ".js"',
    ]);
    expect(imports.dynamicFiles).toEqual([]);
  });

  it("fails on a file it can't parse, naming the file", () => {
    expect(() => readImports(FILE, "import {")).toThrow(/chunk\.js/);
  });
});
