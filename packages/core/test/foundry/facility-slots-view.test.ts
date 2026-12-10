import { describe, expect, it } from "vitest";
import { slotsLineHtml } from "../../src/foundry/facility-slots-view.ts";
import { l, slots } from "./sheet-fixture.ts";

const R = "immersive-bastions.bastion.rooms";

describe("slotsLineHtml", () => {
  it("counts each kind and offers to choose a special facility for a free slot", () => {
    // Act
    const html = slotsLineHtml(
      {
        basic: { value: 2, max: 2, free: 0 },
        special: { value: 3, max: 4, free: 1 },
      },
      true,
      l,
    );

    // Assert
    expect(html).toContain(`${R}.slots.special(value=3,max=4)`);
    expect(html).toContain(`${R}.slots.free(count=1)`);
    expect(html).toContain(`${R}.slots.basic(value=2,max=2)`);
    expect(html).toContain('data-ib-guide-link="facilities"');
    // The counts and the "?" stay together; the buttons wrap as a group.
    expect(html).toMatch(
      /^<div class="ib-slotbar ib-row"><span class="ib-row"><span>.*<\/span><span>.*<\/span><button[^>]*data-ib-guide-link="facilities"[^>]*>\?<\/button><\/span><span class="ib-row ib-end"><button/,
    );
    expect(html).toContain(
      `class="ib-btn ib-primary" data-ib-room-choose="special"`,
    );
    expect(html).toContain(`${R}.chooseSpecial`);
    expect(html).toContain(`class="ib-btn" data-ib-room-choose="basic"`);
    expect(html).toContain(`${R}.buildBasic`);
    expect(html).not.toContain(`${R}.chooseBasic`);
  });

  it("chooses a basic facility for a free basic slot, and offers no special one without a slot", () => {
    const html = slotsLineHtml(slots(1, 0), true, l);

    expect(html).toContain(`${R}.chooseBasic`);
    expect(html).not.toContain(`${R}.buildBasic`);
    expect(html).not.toContain('data-ib-room-choose="special"');
  });

  it("offers nothing to someone who can't manage the bastion", () => {
    const html = slotsLineHtml(slots(1, 1), false, l);

    expect(html).toContain(`${R}.slots.special`);
    expect(html).not.toContain("data-ib-room-choose");
  });

  it("offers no basic facility before the level allows any", () => {
    const html = slotsLineHtml(slots(0, 0, 0), true, l);

    expect(html).not.toContain("data-ib-room-choose");
  });

  it("puts a line of its caller's at the end of the bar", () => {
    const html = slotsLineHtml(slots(1, 1), true, l, "<div>draw</div>");

    expect(html).toMatch(/<div>draw<\/div><\/div>$/);
  });
});
