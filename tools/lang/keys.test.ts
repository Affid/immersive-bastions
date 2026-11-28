import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * In the core package, every whole key the code hands to a localize call, as
 * `${MODULE_ID}.some.key` in a template literal, must exist in the English
 * language file. Keys built from parts are left to the tests of the code
 * that builds them.
 */

/** The module package whose code and language file are compared. */
const root = join(import.meta.dirname, "..", "..", "packages", "core");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

/** A whole key handed to a localize call: `localize(` or `l(`. */
const WHOLE_KEY = /(?:localize|\bl)\(\s*`\$\{MODULE_ID\}\.([A-Za-z0-9.]+)`/g;

function has(data: unknown, path: string): boolean {
  let node = data;
  for (const part of path.split(".")) {
    if (typeof node !== "object" || node === null || !(part in node))
      return false;
    node = (node as Record<string, unknown>)[part];
  }
  // A whole string, or a group the code adds to (`const T = ...`).
  return (
    typeof node === "string" || (typeof node === "object" && node !== null)
  );
}

describe("the language file", () => {
  it("has every whole key the code names", () => {
    // Arrange
    const lang = JSON.parse(
      readFileSync(join(root, "lang", "en.json"), "utf8"),
    ) as Record<string, unknown>;
    const ours = lang["immersive-bastions"];
    const keys = sources(join(root, "src")).flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(WHOLE_KEY)].map(
        (m) => m[1] ?? "",
      ),
    );

    // Act
    const missing = [...new Set(keys)].filter((key) => !has(ours, key));

    // Assert
    expect(keys.length).toBeGreaterThan(10);
    expect(missing).toEqual([]);
  });
});
