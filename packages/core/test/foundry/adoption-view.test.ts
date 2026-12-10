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

  it("draws each character as a card with its portrait", () => {
    const html = adoptionHtml([{ ...rows, img: "portraits/hero.webp" }], l);
    expect(html).toContain('<section class="ib-card ib-adopt-character">');
    expect(html).toContain(
      '<img class="ib-avatar" src="portraits/hero.webp" alt="">',
    );
    expect(html).toMatch(/<h3 class="ib-card-title">Hero &lt;b&gt;<\/h3>/);
  });

  it("counts each list in its caption", () => {
    const html = adoptionHtml([rows], l);
    expect(html).toContain(
      '<caption>immersive-bastions.adoption.staffList <span class="ib-chip">2</span></caption>',
    );
  });

  it("shows dnd5e's card as a badge, paid or unpaid", () => {
    const unpaid = {
      ...rows,
      orders: rows.orders.map((o) => ({
        ...o,
        card: { gold: 8, paid: false },
      })),
    };
    expect(adoptionHtml([rows], l)).toContain(
      'class="ib-badge ib-ledger-paid"',
    );
    expect(adoptionHtml([unpaid], l)).toContain(
      'class="ib-badge ib-ledger-awaiting"',
    );
  });

  it("makes Apply the primary button, first in the footer", () => {
    expect(adoptionHtml([rows], l)).toContain(
      '<div class="ib-row ib-foot"><button type="submit" class="ib-btn ib-primary">',
    );
  });

  it("says nothing waits in a card with a tick", () => {
    const html = adoptionHtml([], l);
    expect(html).toContain('class="ib-card ib-done"');
    expect(html).toContain("fa-check");
  });
});
