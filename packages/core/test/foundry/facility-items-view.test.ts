import { describe, expect, it } from "vitest";
import {
  facilityItemsHtml,
  makeLabel,
  type MakerRow,
} from "../../src/foundry/facility-items-view.ts";

const T = "immersive-bastions.facilityItems";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}[${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(";")}]`
    : key;

const row = (over: Partial<MakerRow> = {}): MakerRow => ({
  key: "special:smithy",
  kind: "special",
  name: "Smithy",
  img: "icons/environment/settlement/blacksmith.webp",
  level: 5,
  order: "Craft",
  size: "Roomy",
  hirelings: 2,
  note: "",
  present: false,
  ...over,
});

const basic = row({
  key: "basic:kitchen",
  kind: "basic",
  name: "Kitchen",
  level: 5,
  order: "",
  size: "Cramped",
  hirelings: 0,
});

describe("facilityItemsHtml", () => {
  it("says what it makes and where, with a table per kind", () => {
    // Act
    const html = facilityItemsHtml(
      { rows: [row(), basic], pack: "Bastion facilities", dmg: false },
      l,
    );

    // Assert
    expect(html).toContain(`${T}.intro[pack=Bastion facilities]`);
    expect(html).toContain(`${T}.caption.special[count=1;total=1]`);
    expect(html).toContain(`${T}.caption.basic[count=1;total=1]`);
    expect(html).toContain(`${T}.heads.hirelings`);
    expect(html).not.toContain(`${T}.dmg`);
    expect(html).toContain(
      '<img class="ib-thumb" src="icons/environment/settlement/blacksmith.webp" alt="">Smithy',
    );
    expect(html).toContain("<td>5</td><td>Craft</td><td>Roomy</td><td>2</td>");
    expect(html).toContain("<td>Cramped</td></tr>");
  });

  it("ticks each facility to make, and marks those already there", () => {
    // Act
    const html = facilityItemsHtml(
      {
        rows: [row(), row({ key: "special:pub", name: "Pub", present: true })],
        pack: "Bastion facilities",
        dmg: true,
      },
      l,
    );

    // Assert
    expect(html).toContain(
      `<input type="checkbox" name="make" value="special:smithy" checked aria-label="${T}.tick[name=Smithy]">`,
    );
    expect(html).not.toContain('value="special:pub"');
    expect(html).toContain(
      `<td><span class="ib-ledger-paid" role="img" aria-label="${T}.present"><i class="fa-solid fa-check" inert></i></span></td>`,
    );
    expect(html).not.toContain("ib-badge");
    expect(html).toContain(`${T}.caption.special[count=1;total=2]`);
    expect(html).toContain(`${T}.make[count=1]`);
    expect(html).toContain(`${T}.dmg`);
  });

  it("turns Make off when nothing is left to make", () => {
    // Act
    const html = facilityItemsHtml(
      { rows: [row({ present: true })], pack: "P", dmg: false },
      l,
    );

    // Assert
    expect(html).toContain('data-ib-make="go" disabled');
    expect(html).toMatch(
      /<div class="ib-row ib-foot"><button[^>]*ib-primary" data-ib-make="go"/,
    );
    expect(makeLabel(0, l)).toBe(`${T}.make[count=0]`);
  });

  it("shows a facility's other numbers and escapes every name", () => {
    // Act
    const html = facilityItemsHtml(
      {
        rows: [row({ name: "<b>Barrack</b>", note: "12 defenders" })],
        pack: "<i>P</i>",
        dmg: false,
      },
      l,
    );

    // Assert
    expect(html).toContain("&lt;b&gt;Barrack&lt;/b&gt;");
    expect(html).toContain('<span class="ib-muted">(12 defenders)</span>');
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<i>P");
  });
});
