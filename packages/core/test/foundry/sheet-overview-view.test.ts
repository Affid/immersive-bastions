import { describe, expect, it } from "vitest";
import type { NextStep } from "../../src/domain/next-steps.ts";
import { overviewHtml } from "../../src/foundry/sheet-overview-view.ts";
import {
  basicTile,
  l,
  model,
  slots,
  summary,
  T,
  tile,
} from "./sheet-fixture.ts";

const pay: NextStep = {
  kind: "pay",
  facilityId: "f2",
  name: "Laboratory",
  order: "craft",
  gp: 25,
  entryId: "e1",
};
const idle = (id: string, name: string): NextStep => ({
  kind: "idle",
  facilityId: id,
  name,
});

describe("overviewHtml: the top", () => {
  it("shows the turn and what waits as badges, with Manage bastion", () => {
    // Act
    const html = overviewHtml(model({ tiles: [tile()] }), summary(), l);

    // Assert
    expect(html).toContain(
      `${T}.turn(turn=3,mode=immersive-bastions.panel.mode.orders)`,
    );
    expect(html).toMatch(
      /class="ib-badge ib-st-awaiting">[^]*?immersive-bastions\.sheet\.counts\.awaiting\(count=1\)/,
    );
    expect(html).not.toContain(`${T}.counts.working`);
    expect(html).not.toContain(`${T}.counts.idle`);
    expect(html).toContain("data-ib-open-bastion>");
    expect(html).toContain(`${T}.open`);
  });

  it("keeps How bastions work and Manage bastion beside the badges", () => {
    // Act
    const html = overviewHtml(model({ tiles: [tile()] }), summary(), l);

    // Assert
    expect(html).toMatch(
      /<div class="ib-row"><span class="ib-row ib-grow"><span class="ib-badge">[^]*?<\/span><span class="ib-end ib-row">/,
    );
  });
});

describe("overviewHtml: the figures", () => {
  it("shows the purse, special facilities of those allowed, basic ones, hirelings and defenders", () => {
    // Act
    const html = overviewHtml(
      model({
        tiles: [tile()],
        slots: {
          basic: { value: 2, max: 2, free: 0 },
          special: { value: 3, max: 4, free: 1 },
        },
        staff: { hirelings: 5, defenders: 4, defenderMax: 12 },
      }),
      summary(),
      l,
    );

    // Assert
    expect(html).toContain("<strong>140 immersive-bastions.coins.gp</strong>");
    expect(html).toContain(`${T}.purse`);
    expect(html).toContain("<strong>3 / 4</strong>");
    expect(html).toContain("DND5E.FACILITY.Types.Special.Label.other");
    expect(html).toContain(`${T}.basicCount(count=2)`);
    expect(html).toContain("<strong>5</strong>");
    expect(html).toContain("DND5E.FACILITY.FIELDS.hirelings.max.label");
    expect(html).toContain("<strong>4 / 12</strong>");
    expect(html).toContain("DND5E.FACILITY.FIELDS.defenders.max.label");
  });

  it("shows the defenders alone when no facility has places for them", () => {
    const html = overviewHtml(
      model({ staff: { hirelings: 0, defenders: 0, defenderMax: 0 } }),
      summary(),
      l,
    );

    expect(html).toContain(
      "<strong>0</strong><span>DND5E.FACILITY.FIELDS.defenders.max.label",
    );
  });
});

describe("overviewHtml: next steps", () => {
  it("lists up to three steps, each with its button, the first one primary", () => {
    // Act
    const html = overviewHtml(
      model({ tiles: [tile()], slots: slots(0, 0) }),
      summary({
        steps: [
          pay,
          idle("f3", "Garden"),
          idle("f4", "Barrack"),
          idle("f5", "Pub"),
        ],
      }),
      l,
    );

    // Assert
    expect(html).toContain("immersive-bastions.steps.title");
    expect(html).toContain('class="ib-btn ib-primary" data-ib-step-pay="e1"');
    expect(html).toContain('class="ib-btn" data-ib-step-order="f3"');
    expect(html).toContain('data-ib-step-order="f4"');
    expect(html).not.toContain('data-ib-step-order="f5"');
  });

  it("lets a step's text wrap beside its button", () => {
    // Act
    const html = overviewHtml(
      model({ tiles: [tile()], slots: slots(0, 0) }),
      summary({ steps: [pay] }),
      l,
    );

    // Assert
    expect(html).toMatch(
      /<li class="ib-first"><span class="ib-grow">[^<]*<\/span><button/,
    );
  });

  it("offers a free slot as a step with dnd5e's picker, after the bastion's own steps", () => {
    // Act
    const html = overviewHtml(
      model({ tiles: [tile()], slots: slots(1, 2) }),
      summary({ steps: [pay] }),
      l,
    );

    // Assert
    expect(html).toContain(`${T}.free.special(count=2)`);
    expect(html).toContain(`${T}.free.basic(count=1)`);
    expect(html.indexOf("data-ib-step-pay")).toBeLessThan(
      html.indexOf('data-facility-type="special"'),
    );
    expect(html.indexOf('data-facility-type="special"')).toBeLessThan(
      html.indexOf('data-facility-type="basic"'),
    );
    expect(html).toContain(
      'data-action="findItem" data-item-type="facility" data-facility-type="special"',
    );
  });

  it("leaves free slots out of a sheet that can't be edited", () => {
    const html = overviewHtml(
      model({ editable: false, tiles: [tile()], slots: slots(1, 1) }),
      summary(),
      l,
    );

    expect(html).not.toContain("findItem");
    expect(html).not.toContain(`${T}.free.`);
  });
});

describe("overviewHtml: the facility tiles", () => {
  it("draws a tile per facility that opens the Bastion window at it", () => {
    // Act
    const html = overviewHtml(
      model({
        tiles: [basicTile, tile({ img: "icons/smithy.webp" })],
      }),
      summary(),
      l,
    );

    // Assert
    expect(html).toContain(`${T}.atTurnEnd`);
    expect(html).toContain('data-ib-tile="f1"');
    expect(html).toContain(`title="${T}.tileOf(facility=Smithy)"`);
    expect(html).toContain(
      '<img class="ib-fart-img" src="icons/smithy.webp" alt="">',
    );
    expect(html).toContain("ib-st-working");
    expect(html).toContain('style="width: 43%"');
    expect(html).toContain("Craft: 4 day(s) left after this turn.");
    // Special facilities first
    expect(html.indexOf('data-ib-tile="f1"')).toBeLessThan(
      html.indexOf('data-ib-tile="b1"'),
    );
  });

  it("names a basic facility as such, with no badge or forecast", () => {
    const html = overviewHtml(model({ tiles: [basicTile] }), summary(), l);

    expect(html).toContain("DND5E.FACILITY.Types.Basic.Label.one");
    expect(html).not.toContain("ib-st-idle");
    expect(html).not.toContain("Idle.");
  });

  it("shows a basic facility being built by its badge", () => {
    const html = overviewHtml(
      model({ tiles: [{ ...basicTile, status: "unbuilt" }] }),
      summary(),
      l,
    );

    expect(html).toContain("ib-st-unbuilt");
  });

  it("shows a facility held for the GM as such", () => {
    const html = overviewHtml(
      model({ tiles: [tile({ status: "awaiting", held: true })] }),
      summary(),
      l,
    );

    expect(html).toContain("ib-st-held");
  });

  it("shows a facility's defenders of their places on its tile, as slots", () => {
    const html = overviewHtml(
      model({ tiles: [tile({ defenders: { count: 5, max: 12 } }), basicTile] }),
      summary(),
      l,
    );

    expect(html).toContain(
      "immersive-bastions.bastion.rooms.defenders(count=5,max=12)",
    );
    expect(html.match(/class="ib-slot"/g)).toHaveLength(5);
    expect(html.match(/class="ib-slot ib-empty"/g)).toHaveLength(7);
  });

  it("shows a facility's trade on its tile, escaped", () => {
    const html = overviewHtml(
      model({
        tiles: [
          tile({ trade: ["Goods worth 120 of 500 gp", "<b>Buying</b>"] }),
          basicTile,
        ],
      }),
      summary(),
      l,
    );

    expect(html).toContain("<span>Goods worth 120 of 500 gp</span>");
    expect(html).toContain("<span>&lt;b&gt;Buying&lt;/b&gt;</span>");
    expect(html.match(/Goods worth/g)).toHaveLength(1);
  });

  it("escapes names, pictures and forecasts", () => {
    const html = overviewHtml(
      model({
        tiles: [
          tile({
            name: "<b>Smithy</b>",
            img: 'x" onerror="alert(1)',
            outcome: "<script>",
          }),
        ],
      }),
      summary({ steps: [idle("f1", "<img src=x onerror=alert(1)>")] }),
      l,
    );

    expect(html).not.toContain("<b>Smithy");
    expect(html).not.toContain('x" onerror');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x");
  });
});
