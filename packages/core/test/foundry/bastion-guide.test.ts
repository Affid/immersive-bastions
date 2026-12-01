import { describe, expect, it } from "vitest";
import en from "../../lang/en.json";
import { guideHtml, guidePart } from "../../src/foundry/bastion-guide.ts";
import { GUIDE_SECTIONS } from "../../src/foundry/guide-link.ts";

const G = "immersive-bastions.guide";
const l = (key: string): string => key;

/** The English text of a key, as Foundry would give it. */
function english(key: string): string {
  let node: unknown = en;
  for (const part of key.split(".")) {
    node = (node as Record<string, unknown> | undefined)?.[part];
  }
  return typeof node === "string" ? node : key;
}

describe("guideHtml", () => {
  it("opens with what the guide is, pointing to the DMG's chapter for the rules", () => {
    const html = guideHtml(l);

    expect(html).toContain(`${G}.intro`);
    expect(english(`${G}.intro`)).toContain("Dungeon Master's Guide");
  });

  it("has a card per section, its title focusable for the '?' links, ending with what the module does", () => {
    // Act
    const html = guideHtml(l);

    // Assert
    for (const section of GUIDE_SECTIONS) {
      expect(html).toContain(
        `<h3 class="ib-card-title" tabindex="-1" data-ib-guide-sec="${section}">${G}.${section}.title</h3>`,
      );
      expect(html).toContain(`${G}.${section}.body`);
      expect(html).toContain(`${G}.${section}.module`);
    }
    expect(html.split(`${G}.inModule`)).toHaveLength(GUIDE_SECTIONS.length + 1);
  });

  it("says what each of dnd5e's orders does, in a line each", () => {
    const html = guideHtml(l);

    for (const order of [
      "craft",
      "harvest",
      "trade",
      "recruit",
      "research",
      "empower",
      "enlarge",
      "build",
    ])
      expect(html).toContain(`<li>${G}.orderLines.${order}</li>`);
  });

  it("has English for every key it uses", () => {
    const keys = [
      ...guideHtml(l).matchAll(/immersive-bastions\.guide\.[A-Za-z.]+/g),
    ].map((m) => m[0]);

    for (const key of keys) expect(english(key)).not.toBe(key);
  });

  it("is the window's last tab", () => {
    expect(guidePart.tab).toBe("guide");
  });
});
