import { describe, expect, it } from "vitest";
import type {
  BastionSummary,
  StepFacility,
} from "../../src/domain/next-steps.ts";
import {
  sheetHtml,
  sheetModel,
  type SheetModel,
} from "../../src/foundry/sheet-bastion-view.ts";

const T = "immersive-bastions.sheet";
/** Keys and their data, without quotes, which the view escapes. */
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}(${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")})`
    : key;

const slots = (basic: number, special: number) => ({
  basic: { value: 0, max: 2, free: basic },
  special: { value: 0, max: 2, free: special },
});

function model(over: Partial<SheetModel> = {}): SheetModel {
  return {
    name: "Seren",
    days: 7,
    editable: true,
    facilities: 0,
    slots: slots(2, 2),
    ...over,
  };
}

function step(over: Partial<StepFacility> = {}): StepFacility {
  return {
    id: "f1",
    name: "Smithy",
    special: true,
    status: "working",
    order: "craft",
    daysLeft: 4,
    orders: 1,
    ...over,
  };
}

function summary(over: Partial<BastionSummary> = {}): BastionSummary {
  return {
    facilities: [],
    steps: [{ kind: "busy" }],
    counts: {
      working: 2,
      idle: 1,
      awaiting: 1,
      locked: 0,
      disabled: 0,
      unbuilt: 0,
    },
    mode: "orders",
    choices: 0,
    turn: 3,
    purse: { pp: 0, gp: 140, ep: 0, sp: 0, cp: 0 },
    ...over,
  };
}

describe("sheetHtml without facilities", () => {
  it("starts the bastion in three steps, with dnd5e's own pickers for each free slot", () => {
    // Act
    const html = sheetHtml(model(), l);

    // Assert
    expect(html).toContain(`${T}.start.title`);
    expect(html).toContain(`${T}.start.basic(count=2)`);
    expect(html).toContain(`${T}.start.special(count=2)`);
    expect(html).toContain(`${T}.start.order`);
    expect(
      html.match(
        /data-action="findItem" data-item-type="facility" data-facility-type="basic"/g,
      ),
    ).toHaveLength(2);
    expect(html.match(/data-facility-type="special"/g) ?? []).toHaveLength(2);
    expect(html.indexOf(`${T}.choose.basic`)).toBeLessThan(
      html.indexOf(`${T}.choose.special`),
    );
  });

  it("leaves the pickers out of a sheet that can't be edited", () => {
    expect(sheetHtml(model({ editable: false }), l)).not.toContain("findItem");
  });

  it("starts again once every facility is gone, though the bastion stays", () => {
    const html = sheetHtml(model({ summary: summary() }), l);

    expect(html).toContain(`${T}.start.title`);
    expect(html).not.toContain(`${T}.turn`);
  });
});

describe("sheetHtml with facilities", () => {
  it("sums up the turn, the purse, the facilities and the next step", () => {
    // Act
    const html = sheetHtml(
      model({
        facilities: 4,
        summary: summary({
          steps: [
            {
              kind: "pay",
              facilityId: "f2",
              name: "Laboratory",
              order: "craft",
              gp: 25,
              entryId: "e1",
            },
          ],
        }),
      }),
      l,
    );

    // Assert
    expect(html).toContain(
      `${T}.turn(turn=3,mode=immersive-bastions.panel.mode.orders)`,
    );
    expect(html).toContain("140 immersive-bastions.coins.gp");
    expect(html).toContain(`${T}.counts.working(count=2)`);
    expect(html).toContain(`${T}.counts.idle(count=1)`);
    expect(html).not.toContain(`${T}.counts.locked`);
    expect(html).toContain('data-ib-step-pay="e1"');
    expect(html).toContain(`data-ib-open-bastion>`);
    expect(html).toContain(`${T}.open`);
  });

  it("lists no facilities: they are in the Bastion window", () => {
    const html = sheetHtml(
      model({ facilities: 4, slots: slots(0, 0), summary: summary() }),
      l,
    );

    expect(html).not.toContain('class="facility');
    expect(html).not.toContain("useFacility");
    expect(html).not.toContain("showDocument");
    expect(html).not.toContain(`${T}.start.title`);
  });

  it("offers dnd5e's pickers after the card: free special slots, then build a basic facility", () => {
    // Arrange: no basic slot left, so dnd5e's "build" picker
    const html = sheetHtml(
      model({ facilities: 3, slots: slots(0, 1), summary: summary() }),
      l,
    );

    // Assert
    expect(html.indexOf("data-ib-open-bastion")).toBeLessThan(
      html.indexOf(`${T}.choose.special`),
    );
    expect(html.indexOf(`${T}.choose.special`)).toBeLessThan(
      html.indexOf(`${T}.choose.build`),
    );
    expect(html).not.toContain(`${T}.choose.basic`);
  });

  it("offers a free basic slot as a choice", () => {
    const html = sheetHtml(
      model({ facilities: 3, slots: slots(1, 0), summary: summary() }),
      l,
    );

    expect(html).toContain(`${T}.choose.basic`);
    expect(html).not.toContain(`${T}.choose.build`);
    expect(html).not.toContain(`${T}.choose.special`);
  });

  it("says the bastion isn't set up when its actor is missing", () => {
    const html = sheetHtml(model({ facilities: 1 }), l);

    expect(html).toContain("immersive-bastions.bastion.notReady");
    expect(html).toContain("data-ib-open-bastion");
  });

  it("escapes the names it draws", () => {
    const start = sheetHtml(model({ name: "<i>Seren</i>" }), l);
    const card = sheetHtml(
      model({
        facilities: 1,
        summary: summary({
          steps: [
            {
              kind: "idle",
              facilityId: "f1",
              name: "<img src=x onerror=alert(1)>",
            },
          ],
        }),
      }),
      l,
    );

    expect(start).not.toContain("<i>Seren");
    expect(card).not.toContain("<img src=x");
    expect(card).toContain("&lt;img src=x");
  });
});

describe("sheetModel", () => {
  it("works out the free slots and the summary from what the entry read", () => {
    // Act
    const built = sheetModel({
      name: "Seren",
      days: 7,
      editable: true,
      facilities: 3,
      level: 9,
      chosen: { basic: 2, special: 1 },
      advancement: { basic: { 5: 2 }, special: { 5: 2, 9: 4 } },
      state: {
        facilities: [step({ status: "idle", order: "" })],
        mode: "undecided",
        choices: 0,
        turn: 1,
        purse: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
      },
    });

    // Assert
    expect(built.slots).toEqual({
      basic: { value: 2, max: 2, free: 0 },
      special: { value: 1, max: 4, free: 3 },
    });
    expect(built.summary?.steps.map((s) => s.kind)).toEqual(["idle", "choose"]);
    expect(built.summary?.counts.idle).toBe(1);
    expect(built.facilities).toBe(3);
    expect("level" in built).toBe(false);
  });

  it("reads an unreadable slot table as no slots, and no state as no summary", () => {
    const built = sheetModel({
      name: "Seren",
      days: 7,
      editable: true,
      facilities: 0,
      level: 9,
      chosen: { basic: 0, special: 0 },
      advancement: undefined,
    });

    expect(built.slots.special.max).toBe(0);
    expect(built.summary).toBeUndefined();
  });
});
