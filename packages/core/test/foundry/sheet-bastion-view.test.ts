import { describe, expect, it } from "vitest";
import { sheetHtml, sheetModel } from "../../src/foundry/sheet-bastion-view.ts";
import {
  basicTile,
  l,
  model,
  slots,
  summary,
  T,
  tile,
} from "./sheet-fixture.ts";

describe("sheetHtml before any special facility", () => {
  it("starts the bastion in three steps, each choosing step counting and offering dnd5e's picker", () => {
    // Arrange: one basic facility chosen of two
    const html = sheetHtml(
      model({
        tiles: [basicTile],
        slots: {
          basic: { value: 1, max: 2, free: 1 },
          special: { value: 0, max: 2, free: 2 },
        },
      }),
      l,
    );

    // Assert
    expect(html).toContain(`${T}.start.title`);
    expect(html).toContain(`${T}.start.basic(count=2)`);
    expect(html).toContain(`${T}.start.chosen(value=1,max=2)`);
    expect(html).toContain(`${T}.start.chosen(value=0,max=2)`);
    expect(html).toContain(`${T}.start.order`);
    expect(
      html.match(
        /data-action="findItem" data-item-type="facility" data-facility-type="basic"/g,
      ),
    ).toHaveLength(1);
    expect(html.match(/data-facility-type="special"/g)).toHaveLength(1);
    expect(html).toContain(`${T}.choose.button`);
    expect(html).toContain(`aria-label="${T}.choose.special"`);
    expect(html).toContain("data-ib-open-guide");
    expect(html).toContain("immersive-bastions.guide.open");
  });

  it("draws no placeholders", () => {
    const html = sheetHtml(model(), l);

    expect(html).not.toContain("ib-choose");
    expect(html).not.toContain("ib-pickers");
    expect(html).not.toContain(`${T}.choose.build`);
  });

  it("ticks a step off once its slots are filled, with no picker left", () => {
    const html = sheetHtml(
      model({ tiles: [basicTile, basicTile], slots: slots(0, 2) }),
      l,
    );

    expect(html).toContain('<li class="ib-done">');
    expect(html).not.toContain('data-facility-type="basic"');
    expect(html).toContain('data-facility-type="special"');
  });

  it("turns on Manage bastion in step 3 once there is a facility", () => {
    const none = sheetHtml(model(), l);
    const some = sheetHtml(model({ tiles: [basicTile] }), l);

    expect(none).toMatch(/data-ib-open-bastion disabled/);
    expect(some).toContain("data-ib-open-bastion>");
  });

  it("leaves the pickers out of a sheet that can't be edited", () => {
    expect(sheetHtml(model({ editable: false }), l)).not.toContain("findItem");
  });

  it("keeps the start steps while only basic facilities exist, though the bastion is set up", () => {
    const html = sheetHtml(
      model({ tiles: [basicTile], summary: summary() }),
      l,
    );

    expect(html).toContain(`${T}.start.title`);
    expect(html).not.toContain(`${T}.turn`);
  });
});

describe("sheetHtml with special facilities", () => {
  it("draws the overview once a special facility exists", () => {
    const html = sheetHtml(model({ tiles: [tile()], summary: summary() }), l);

    expect(html).not.toContain(`${T}.start.title`);
    expect(html).toContain(
      `${T}.turn(turn=3,mode=immersive-bastions.panel.mode.orders)`,
    );
    expect(html).toContain("data-ib-open-guide");
  });

  it("says the bastion isn't set up when its actor is missing", () => {
    const html = sheetHtml(model({ tiles: [tile()] }), l);

    expect(html).toContain("immersive-bastions.bastion.notReady");
    expect(html).toContain("data-ib-open-bastion");
  });

  it("escapes the character's name", () => {
    const html = sheetHtml(model({ name: "<i>Seren</i>" }), l);

    expect(html).not.toContain("<i>Seren");
    expect(html).toContain("&lt;i&gt;Seren");
  });
});

describe("sheetModel", () => {
  it("works out the free slots and the summary from what the entry read", () => {
    // Act
    const built = sheetModel({
      name: "Seren",
      days: 7,
      editable: true,
      tiles: [tile()],
      staff: { hirelings: 2, defenders: 0, defenderMax: 0 },
      level: 9,
      chosen: { basic: 2, special: 1 },
      advancement: { basic: { 5: 2 }, special: { 5: 2, 9: 4 } },
      state: {
        facilities: [
          {
            id: "f1",
            name: "Smithy",
            special: true,
            status: "idle",
            order: "",
            daysLeft: 0,
            orders: 1,
          },
        ],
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
    expect(built.tiles).toHaveLength(1);
    expect(built.staff.hirelings).toBe(2);
    expect("level" in built).toBe(false);
  });

  it("reads an unreadable slot table as no slots, and no state as no summary", () => {
    const built = sheetModel({
      name: "Seren",
      days: 7,
      editable: true,
      tiles: [],
      staff: { hirelings: 0, defenders: 0, defenderMax: 0 },
      level: 9,
      chosen: { basic: 0, special: 0 },
      advancement: undefined,
    });

    expect(built.slots.special.max).toBe(0);
    expect(built.summary).toBeUndefined();
  });
});
