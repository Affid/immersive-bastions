import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every button the module draws in its windows carries a class, `ib-btn`
 * at least, so it reads as a button (docs/PLAN-PLAY-FIXES.md 4): dnd5e's
 * own button on a card's light background barely shows. This scans the
 * source, so a new bare button can't slip back.
 */

const SRC = join(import.meta.dirname, "../../packages/core/src");

/**
 * Files whose buttons sit in someone else's markup and take its look:
 * chat cards' `card-buttons`, styled by dnd5e as its own cards' buttons,
 * and the "Presets" button in Foundry's region configuration.
 */
const FOREIGN: ReadonlySet<string> = new Set([
  "html.ts",
  "choice-buttons.ts",
  "rest-choose.ts",
  "region-binding.ts",
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

/** Where the tag opened at `start` ends, skipping `${...}` in it. */
function tagEnd(text: string, start: number): number {
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    if (text.startsWith("${", i)) {
      depth += 1;
      i += 1;
    } else if (text[i] === "{" && depth > 0) depth += 1;
    else if (text[i] === "}" && depth > 0) depth -= 1;
    else if (text[i] === ">" && depth === 0) return i;
  }
  return text.length;
}

/** Every `<button ...>` tag in a text, as written. */
function buttonTags(text: string): readonly string[] {
  const tags: string[] = [];
  let at = text.indexOf("<button");
  while (at >= 0) {
    tags.push(text.slice(at, tagEnd(text, at) + 1));
    at = text.indexOf("<button", at + 1);
  }
  return tags;
}

/** A class of its own, or a tab, which has a rule of its own. */
const styled = (tag: string): boolean =>
  /\sclass="/.test(tag) || /\srole="tab"/.test(tag);

describe("the source's buttons", () => {
  it("reads whole tags, past the expressions in them", () => {
    const tags = buttonTags(
      'a <button type="button" data-x="${b > 1 ? "y" : `${c}`}" class="ib-btn">B</button> <button ${attrs}>C</button>',
    );

    expect(tags).toEqual([
      '<button type="button" data-x="${b > 1 ? "y" : `${c}`}" class="ib-btn">',
      "<button ${attrs}>",
    ]);
    expect(tags.map(styled)).toEqual([true, false]);
    expect(styled('<button type="button" role="tab" id="x">')).toBe(true);
  });

  it("gives every button in the module's windows a class", () => {
    const files = sourceFiles(SRC);
    const bare = files
      .filter((file) => !FOREIGN.has(basename(file)))
      .flatMap((file) =>
        buttonTags(readFileSync(file, "utf8"))
          .filter((tag) => !styled(tag))
          .map((tag) => `${basename(file)}: ${tag}`),
      );

    expect(files.length).toBeGreaterThan(100);
    expect(bare).toEqual([]);
  });

  it("keeps the list of foreign markup to files that still draw buttons", () => {
    const names = new Set(sourceFiles(SRC).map((file) => basename(file)));
    const drawing = sourceFiles(SRC).filter(
      (file) =>
        FOREIGN.has(basename(file)) &&
        buttonTags(readFileSync(file, "utf8")).length > 0,
    );

    for (const name of FOREIGN) expect(names.has(name)).toBe(true);
    expect(drawing).toHaveLength(FOREIGN.size);
  });
});
