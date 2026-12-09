import { describe, expect, it } from "vitest";
import type { StorageModel } from "../../src/foundry/storage-read.ts";
import { storageHtml } from "../../src/foundry/storage-view.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

const S = "immersive-bastions.storage";

const sword = {
  id: "sword",
  uuid: "Actor.b.Item.sword",
  name: "Longsword",
  img: "icons/sword.webp",
  quantity: 1,
  container: false,
};

const model: StorageModel = {
  sections: [
    { containerId: "store", name: "Smithy", rows: [sword] },
    {
      containerId: null,
      name: "Storehouse",
      rows: [],
      goods: "Goods worth 450 of 2,000 gp",
    },
  ],
  empty: ["Bedroom", "Pub"],
};

describe("storageHtml", () => {
  it("draws a section per room, with its count, Open and a row per item", () => {
    // Act
    const html = storageHtml(model, "Arin Vale", true, l);

    // Assert
    expect(html).toContain(
      `${S}.intro {&quot;name&quot;:&quot;Arin Vale&quot;}`,
    );
    expect(html).toContain(`${S}.one`);
    expect(html).toContain('data-ib-store-open="store"');
    expect(html).toContain(
      '<tr draggable="true" data-ib-drag="Actor.b.Item.sword">',
    );
    expect(html).toContain('src="icons/sword.webp"');
    expect(html).toContain('data-ib-store-take="sword"');
    expect(html).toContain(
      `aria-label="${S}.takeItem {&quot;item&quot;:&quot;Longsword&quot;}"`,
    );
    expect(html).toContain('class="ib-btn"');
  });

  it("shows goods without a count or Open when there is no container", () => {
    const html = storageHtml(model, "Arin Vale", true, l);

    expect(html).toContain("<p>Goods worth 450 of 2,000 gp</p>");
    expect(html.match(/data-ib-store-open/g)).toHaveLength(1);
  });

  it("names the rooms with nothing stored on one line", () => {
    const html = storageHtml(model, "Arin Vale", true, l);

    expect(html).toContain(
      `${S}.nothing {&quot;names&quot;:&quot;Bedroom, Pub&quot;}`,
    );
  });

  it("names the storage each Open opens", () => {
    const general = {
      containerId: "gen",
      name: "General storage",
      rows: [sword],
      general: true as const,
    };

    const html = storageHtml(
      {
        sections: [model.sections[0], general].flatMap((s) => (s ? [s] : [])),
        empty: [],
      },
      "Arin Vale",
      true,
      l,
    );

    expect(html).toContain(
      `${S}.openStorage {&quot;room&quot;:&quot;Smithy&quot;}`,
    );
    expect(html).toContain(
      `${S}.openItem {&quot;item&quot;:&quot;General storage&quot;}`,
    );
  });

  it("counts several items", () => {
    const two = {
      sections: [
        {
          containerId: "store",
          name: "Smithy",
          rows: [sword, { ...sword, id: "axe", name: "Axe" }],
        },
      ],
      empty: [],
    };

    const html = storageHtml(two, "Arin Vale", true, l);

    expect(html).toContain(`${S}.many {&quot;count&quot;:&quot;2&quot;}`);
    expect(html).not.toContain(`${S}.nothing`);
  });

  it("opens a container inside a storage instead of taking it", () => {
    const pack = { ...sword, id: "pack", name: "Backpack", container: true };
    const html = storageHtml(
      {
        sections: [{ containerId: "store", name: "Smithy", rows: [pack] }],
        empty: [],
      },
      "Arin Vale",
      true,
      l,
    );

    expect(html).toContain('data-ib-store-open="pack"');
    expect(html).not.toContain("data-ib-store-take");
  });

  it("has no Take for someone who can't take", () => {
    const html = storageHtml(model, "Arin Vale", false, l);

    expect(html).not.toContain("data-ib-store-take");
    expect(html).not.toContain(`${S}.intro`);
    expect(html).not.toContain("draggable");
  });

  it("says so when nothing is stored at all", () => {
    const html = storageHtml({ sections: [], empty: [] }, "Arin Vale", true, l);

    expect(html).toContain(`${S}.none`);
  });

  it("escapes names and pictures", () => {
    const evil = { ...sword, name: "<b>", img: '"><i>' };
    const html = storageHtml(
      {
        sections: [{ containerId: "store", name: "<s>", rows: [evil] }],
        empty: ["<u>"],
      },
      "<n>",
      true,
      (key) => key,
    );

    expect(html).not.toMatch(/<(b|s|u|n|i)>/);
    expect(html).toContain("&lt;b&gt;");
  });
});
