import { describe, expect, it } from "vitest";
import type {
  BastionSummary,
  StepFacility,
} from "../../src/domain/next-steps.ts";
import {
  sheetHtml,
  sheetModel,
  type SheetModel,
  type SheetRow,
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
    native: false,
    slots: slots(2, 2),
    rows: [],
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

function row(over: Partial<StepFacility> = {}, extra: Partial<SheetRow> = {}) {
  return {
    facility: step(over),
    uuid: `Actor.a.Item.${over.id ?? "f1"}`,
    img: "smithy.webp",
    size: "roomy",
    progress: { value: 3, max: 7 },
    ...extra,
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
  });

  it("leaves the pickers out of a sheet that can't be edited", () => {
    expect(sheetHtml(model({ editable: false }), l)).not.toContain("findItem");
  });
});

describe("sheetHtml with facilities", () => {
  it("sums up the turn, the purse, the facilities and the next step", () => {
    // Act
    const html = sheetHtml(
      model({
        rows: [row()],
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
    expect(html).toContain("data-ib-open-bastion");
  });

  it("draws a row per facility with dnd5e's menu, sheet and order attributes", () => {
    // Act
    const html = sheetHtml(model({ rows: [row()], summary: summary() }), l);

    // Assert
    expect(html).toContain(
      'class="facility ib-frow" data-item-id="f1" data-facility-id="f1"',
    );
    expect(html).toContain(
      'data-action="showDocument" data-uuid="Actor.a.Item.f1"',
    );
    expect(html).toContain("DND5E.FACILITY.Sizes.roomy");
    expect(html).toContain(`${T}.status.working`);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="3"');
    expect(html).toContain(`${T}.daysLeft(days=4)`);
    expect(html).toMatch(/class="ib-btn rollable" data-action="useFacility"/);
  });

  it("offers Pay instead of an order on a room waiting for payment", () => {
    const html = sheetHtml(
      model({
        rows: [
          row(
            {
              status: "awaiting",
              owed: { entryId: "e9", gp: 25, order: "craft" },
            },
            { progress: null },
          ),
        ],
        summary: summary(),
      }),
      l,
    );

    expect(html).toContain('data-ib-step-pay="e9"');
    expect(html).not.toContain('data-action="useFacility"');
  });

  it("gives no order button to a room out of use or without orders", () => {
    const html = sheetHtml(
      model({
        rows: [
          row({ status: "disabled" }),
          row({ id: "f2", orders: 0, status: "idle" }),
        ],
        summary: summary(),
      }),
      l,
    );

    expect(html).not.toContain("useFacility");
  });

  it("puts special facilities first and the free slots after each list", () => {
    // Arrange
    const html = sheetHtml(
      model({
        slots: slots(0, 1),
        rows: [
          row({ id: "b1", name: "Bedroom", special: false, status: "idle" }),
          row({ id: "s1", name: "Smithy" }),
        ],
        summary: summary(),
      }),
      l,
    );

    // Assert: no basic slot left, so dnd5e's "build" picker
    expect(html.indexOf("Smithy")).toBeLessThan(html.indexOf("Bedroom"));
    expect(html).toContain(`${T}.choose.special`);
    expect(html).toContain(`${T}.choose.build`);
    expect(html).not.toContain(`${T}.choose.basic`);
  });

  it("shows a quiet basic facility without a state", () => {
    const html = sheetHtml(
      model({
        rows: [row({ special: false, status: "idle", orders: 0 })],
        summary: summary(),
      }),
      l,
    );

    expect(html).not.toContain(`${T}.status.idle`);
  });

  it("says the bastion isn't set up when its actor is missing", () => {
    const html = sheetHtml(model({ rows: [row()] }), l);

    expect(html).toContain("immersive-bastions.bastion.notReady");
    expect(html).toContain("data-ib-open-bastion");
  });

  it("draws only the card above dnd5e's own lists", () => {
    const html = sheetHtml(
      model({ native: true, rows: [row()], summary: summary() }),
      l,
    );

    expect(html).toContain("data-ib-open-bastion");
    expect(html).not.toContain("ib-frow");
    expect(html).not.toContain("findItem");
  });

  it("escapes the names it draws", () => {
    const html = sheetHtml(
      model({
        name: "<i>Seren</i>",
        rows: [row({ name: "<img src=x onerror=alert(1)>" })],
        summary: summary(),
      }),
      l,
    );

    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x");
  });
});

describe("sheetModel", () => {
  it("works out the free slots and the summary from what the entry read", () => {
    // Act
    const built = sheetModel({
      name: "Seren",
      days: 7,
      editable: true,
      native: false,
      level: 9,
      chosen: { basic: 2, special: 1 },
      advancement: { basic: { 5: 2 }, special: { 5: 2, 9: 4 } },
      rows: [],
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
    expect("level" in built).toBe(false);
  });

  it("reads an unreadable slot table as no slots, and no state as no summary", () => {
    const built = sheetModel({
      name: "Seren",
      days: 7,
      editable: true,
      native: false,
      level: 9,
      chosen: { basic: 0, special: 0 },
      advancement: undefined,
      rows: [],
    });

    expect(built.slots.special.max).toBe(0);
    expect(built.summary).toBeUndefined();
  });
});
