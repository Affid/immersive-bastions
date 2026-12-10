import { describe, expect, it } from "vitest";
import {
  slotTableHtml,
  type SlotTableView,
} from "../../src/foundry/slot-table-view.ts";

const T = "immersive-bastions.slotTable";

/** Keys as they are, with their data after them. */
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}(${Object.values(data).join("|")})` : key;

const view = (patch: Partial<SlotTableView> = {}): SlotTableView => ({
  rows: [
    { key: "barrack", label: "Barrack" },
    { key: "pub", label: "Pub" },
  ],
  values: {
    "barrack.roomy.defenders": "12",
    "pub.vast.hirelings": "4",
  },
  invalid: [],
  ...patch,
});

/** The input tags, in order. */
const inputs = (html: string): string[] => html.match(/<input[^>]*>/g) ?? [];

describe("slotTableHtml", () => {
  it("draws a form with the intro, a header row and a row per facility", () => {
    // Act
    const html = slotTableHtml(view(), l);

    // Assert
    expect(html).toMatch(/^<form[^>]*>/);
    expect(html).toContain(`<p class="hint">${T}.intro</p>`);
    expect(html).toContain('<table class="ib-table">');
    const heads = [...html.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map(
      (m) => m[1],
    );
    expect(heads).toEqual([
      `${T}.facility`,
      `${T}.heads.roomy.hirelings`,
      `${T}.heads.roomy.defenders`,
      `${T}.heads.vast.hirelings`,
      `${T}.heads.vast.defenders`,
    ]);
    const rows = [...html.matchAll(/<th scope="row">([^<]*)<\/th>/g)].map(
      (m) => m[1],
    );
    expect(rows).toEqual(["Barrack", "Pub"]);
  });

  it("gives each cell a numeric text field named and labelled for its facility, size and kind", () => {
    const fields = inputs(slotTableHtml(view(), l));

    expect(fields).toHaveLength(8);
    expect(fields[1]).toBe(
      `<input type="text" inputmode="numeric" name="barrack.roomy.defenders" value="12" placeholder="${T}.same" aria-label="${T}.cell(Barrack|${T}.sizes.roomy|${T}.kinds.defenders)">`,
    );
    expect(fields[6]).toContain(`name="pub.vast.hirelings" value="4"`);
    expect(fields[7]).toContain(`name="pub.vast.defenders" value=""`);
  });

  it("puts the focus on the first field", () => {
    const fields = inputs(slotTableHtml(view(), l));

    expect(fields[0]).toContain(" autofocus");
    expect(fields.slice(1).join("")).not.toContain("autofocus");
  });

  it("marks the fields the window found invalid, and says why", () => {
    // Act
    const html = slotTableHtml(
      view({
        values: { "pub.vast.hirelings": "13" },
        invalid: ["pub.vast.hirelings"],
      }),
      l,
    );

    // Assert
    const fields = inputs(html);
    const marked = fields.filter((f) => f.includes(`aria-invalid="true"`));
    expect(marked).toHaveLength(1);
    expect(marked[0]).toContain(`name="pub.vast.hirelings" value="13"`);
    expect(marked[0]).toContain(
      `aria-describedby="immersive-bastions-slot-table-invalid"`,
    );
    expect(html).toContain(`id="immersive-bastions-slot-table-invalid"`);
    expect(html).toContain(`${T}.invalid`);
    expect(html.match(/ib-invalid-mark/g)).toHaveLength(1);
  });

  it("says nothing is invalid when nothing is", () => {
    const html = slotTableHtml(view(), l);

    expect(html).not.toContain("aria-invalid");
    expect(html).not.toContain(`${T}.invalid`);
  });

  it("says why most rows are empty, naming the facilities the rules enlarge", () => {
    // Act
    const html = slotTableHtml(
      view({
        rows: [
          { key: "arcaneStudy", label: "Arcane Study" },
          { key: "barrack", label: "Barrack" },
          { key: "pub", label: "Pub" },
        ],
      }),
      l,
    );

    // Assert
    expect(html).toContain(`${T}.rulesNote(Barrack, Pub)`);
    expect(html).toContain('class="ib-note"');
  });

  it("shows 'same' in an empty cell", () => {
    // Act
    const fields = inputs(slotTableHtml(view(), l));

    // Assert
    expect(fields.every((f) => f.includes(`placeholder="${T}.same"`))).toBe(
      true,
    );
  });

  it("makes Save the primary button", () => {
    expect(slotTableHtml(view(), l)).toMatch(
      /<button class="ib-btn ib-primary" type="submit"/,
    );
  });

  it("has Save, Reset to the rules and Cancel", () => {
    const html = slotTableHtml(view(), l);

    expect(html).toContain(
      '<div class="ib-row ib-foot"><button class="ib-btn ib-primary" type="submit">',
    );
    expect(html).toContain(`${T}.save`);
    expect(html).toContain(`data-ib-slot="reset"`);
    expect(html).toContain(`${T}.reset`);
    expect(html).toContain(`data-ib-slot="cancel"`);
    expect(html).toContain(`${T}.cancel`);
  });

  it("escapes every label and value", () => {
    // Act
    const html = slotTableHtml(
      view({
        rows: [{ key: "pub", label: `<b>"Pub"</b>` }],
        values: { "pub.roomy.hirelings": `"><script>` },
      }),
      l,
    );

    // Assert
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;b&gt;&quot;Pub&quot;&lt;/b&gt;");
    expect(html).toContain(`value="&quot;&gt;&lt;script&gt;"`);
  });

  it("draws the buttons with no rows at all", () => {
    const html = slotTableHtml(view({ rows: [] }), l);

    expect(inputs(html)).toEqual([]);
    expect(html).toContain(`${T}.save`);
  });
});
