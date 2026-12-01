import { describe, expect, it } from "vitest";
import { charmItemsHtml } from "../../src/foundry/charm-items-view.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

const row = {
  key: "sanctum" as const,
  label: "Sanctum <Charm>",
  value: 'Item.a"b',
  current: "Shiny <b>",
  invalid: false,
};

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
    expect(html).toContain('type="submit"');
    expect(html).toContain('data-ib-charm="reset"');
    expect(html).toContain('data-ib-charm="cancel"');
    expect(html).not.toContain("<b>");
  });

  it("marks invalid rows for screen readers", () => {
    const html = charmItemsHtml({ rows: [{ ...row, invalid: true }] }, l);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("ib-invalid-note");
  });
});
