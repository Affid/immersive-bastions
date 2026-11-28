import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Foundry v14 deprecates `-=key` and `==key` names in updates, and v16
 * drops them: a key's value is deletion() instead. This scans the source,
 * so an old key can't come back in code no test runs.
 */

const SRC = join(import.meta.dirname, "../../packages/core/src");

/** A key that starts with -= or ==, after a quote, a backtick or a dot. */
const OLD_KEY = /[`"'.](-=|==)[$\w]/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

describe("the source", () => {
  it("finds old keys, and leaves arithmetic alone", () => {
    expect(OLD_KEY.test("[`flags.x.-=${id}`]: null")).toBe(true);
    expect(OLD_KEY.test("[`-=${user}`, null]")).toBe(true);
    expect(OLD_KEY.test('{ "flags.x.==y": {} }')).toBe(true);
    expect(OLD_KEY.test("total -= cost;")).toBe(false);
    expect(OLD_KEY.test("a === b")).toBe(false);
  });

  it("uses no -= or == keys", () => {
    const files = sourceFiles(SRC);
    const found = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) =>
          OLD_KEY.test(line)
            ? [`${file}:${String(i + 1)}: ${line.trim()}`]
            : [],
        ),
    );

    expect(files.length).toBeGreaterThan(100);
    expect(found).toEqual([]);
  });
});
