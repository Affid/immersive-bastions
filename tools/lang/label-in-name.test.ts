import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A button whose screen-reader name adds its room keeps its visible words
 * first, so voice control finds it by what it shows (WCAG 2.5.3,
 * docs/PLAN.md 13, item 358).
 */
const file = join(
  import.meta.dirname,
  "..",
  "..",
  "packages",
  "core",
  "lang",
  "en.json",
);
interface Tree {
  readonly [key: string]: Tree | string;
}
const lang = JSON.parse(readFileSync(file, "utf8")) as Tree;

function text(path: string): string {
  const value = path
    .split(".")
    .reduce<Tree | string | undefined>(
      (node, key) => (typeof node === "object" ? node[key] : undefined),
      lang,
    );
  if (typeof value !== "string") throw new Error(`no string at ${path}`);
  return value;
}

const PAIRS: readonly (readonly [string, string])[] = [
  ["immersive-bastions.orderChange.change", "changeIn"],
  ["immersive-bastions.orderChange.cancel", "cancelIn"],
  ["immersive-bastions.bastion.rooms.chooseGuild", "chooseGuildIn"],
  ["immersive-bastions.bastion.rooms.askSpell", "askSpellIn"],
  ["immersive-bastions.draw.drawOne", "drawOneOf"],
];

describe("buttons named with their room", () => {
  it("start their names with the words they show", () => {
    for (const [shown, named] of PAIRS) {
      const label = text(shown);
      const name = text(shown.replace(/[^.]+$/, named));

      expect(name.startsWith(label)).toBe(true);
    }
  });
});
