import { describe, expect, it } from "vitest";
import { charmItemsHtml } from "../../src/foundry/charm-items-view.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

const base = {
  key: "sanctum" as const,
  label: "Sanctum <Charm>",
  value: 'Item.a"b',
  current: "Shiny <b>",
  invalid: false,
};

const row = { ...base, state: "item" as const, img: "icons/shiny.webp" };

describe("charmItemsHtml", () => {
  it("draws a labelled field, the current item and a clear button per row, escaped", () => {
    const html = charmItemsHtml({ rows: [row] }, l);
    expect(html).toContain('<form class="ib-charm-form">');
    expect(html).toContain('<table class="ib-table">');
    expect(html).toContain('data-ib-charm-row="sanctum"');
    expect(html).toContain('name="sanctum" value="Item.a&quot;b"');
    expect(html).toContain("Sanctum &lt;Charm&gt;");
    expect(html).toContain("Shiny &lt;b&gt;");
    expect(html).toContain('data-ib-charm="clear" data-key="sanctum"');
    expect(html).toContain(
      '<div class="ib-row ib-foot"><button class="ib-btn ib-primary" type="submit">',
    );
    expect(html).toContain('data-ib-charm="reset"');
    expect(html).toContain('data-ib-charm="cancel"');
    expect(html).not.toContain("<b>");
  });

  it("marks invalid rows for screen readers", () => {
    const html = charmItemsHtml({ rows: [{ ...row, invalid: true }] }, l);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("ib-invalid-note");
  });

  it("shows the item each charm gives with its picture, or the module's own", () => {
    const html = charmItemsHtml(
      {
        rows: [
          row,
          {
            ...base,
            key: "vitality" as const,
            state: "own" as const,
            current: "Own",
          },
          {
            ...base,
            key: "heroism" as const,
            state: "missing" as const,
            current: "Gone",
          },
        ],
      },
      l,
    );
    expect(html).toContain(
      '<img class="ib-thumb" src="icons/shiny.webp" alt="">',
    );
    expect(html).toContain('<span class="ib-chip">Own</span>');
    expect(html).toContain('<span class="ib-badge ib-st-awaiting">Gone</span>');
  });

  it("draws the field as a drop zone and Save as the primary button", () => {
    const html = charmItemsHtml({ rows: [row] }, l);
    expect(html).toMatch(/<input type="text" class="ib-drop"/);
    expect(html).toMatch(/<button class="ib-btn ib-primary" type="submit"/);
  });
});
