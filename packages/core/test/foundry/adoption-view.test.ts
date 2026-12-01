import { describe, expect, it } from "vitest";
import type { CharacterRows } from "../../src/foundry/adoption-scan.ts";
import { adoptionHtml } from "../../src/foundry/adoption-view.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

const rows: CharacterRows = {
  uuid: "Actor.hero",
  name: "Hero <b>",
  orders: [
    {
      facilityId: "smithy",
      room: "Smithy",
      order: "craft",
      item: "Longsword",
      daysLeft: 4,
      rulesGp: 7,
      reason: "unrecorded",
      card: { gold: 8, paid: true },
      choice: "paid",
    },
  ],
  cards: [{ messageId: "m1", room: "Smithy", order: "craft", gold: 1 }],
  staff: [
    {
      uuid: "Actor.ann",
      name: "Ann",
      role: "hireling",
      rooms: ["Smithy"],
      suggested: true,
    },
    {
      uuid: "Actor.vil",
      name: "Vil",
      role: "defender",
      rooms: ["Smithy"],
      suggested: false,
    },
  ],
  gardens: [{ facilityId: "garden", room: "Garden", slots: 2, guess: "food" }],
};

describe("adoptionHtml", () => {
  it("says so when nothing waits, with no Apply", () => {
    const html = adoptionHtml([], l);
    expect(html).toContain("adoption.nothing");
    expect(html).not.toContain('type="submit"');
  });

  it("draws each decision as a labelled list with its default chosen", () => {
    const html = adoptionHtml([rows], l);
    expect(html).toContain("Hero &lt;b&gt;");
    expect(html).toContain('<table class="ib-table">');
    expect(html).toContain('name="o|Actor.hero|smithy|craft"');
    expect(html).toMatch(/<option value="paid" selected>/);
    expect(html).toContain('name="c|Actor.hero|m1"');
    expect(html).toMatch(/<option value="letGo" selected>/);
    expect(html).toMatch(
      /name="s\|Actor\.hero\|Actor\.ann"[^>]*><option value="link" selected>/,
    );
    expect(html).toMatch(
      /name="s\|Actor\.hero\|Actor\.vil"[^>]*><option value="link">[^<]*<\/option><option value="leave" selected>/,
    );
    expect(html).toContain('name="g|Actor.hero|garden|0"');
    expect(html).toContain('name="g|Actor.hero|garden|1"');
    expect(html).toMatch(/<option value="food" selected>/);
    expect(html).toContain("aria-label=");
    expect(html).toContain('type="submit"');
  });

  it("shows a held room with no card of dnd5e's", () => {
    const html = adoptionHtml(
      [
        {
          ...rows,
          orders: rows.orders.map((o) => ({ ...o, card: null, order: "" })),
        },
      ],
      l,
    );
    expect(html).toContain("adoption.noCard");
  });
});
