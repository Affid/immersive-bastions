import { describe, expect, it } from "vitest";
import {
  orderButtonsHtml,
  orderCardHtml,
} from "../../src/foundry/order-card-view.ts";

const T = "immersive-bastions.orderChange";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;
const room = { id: "f1", name: "Smithy" };

describe("orderCardHtml", () => {
  it("shows the badge, the owner's line and both buttons", () => {
    const html = orderCardHtml(
      room,
      { badge: "open", note: "calendar", cancel: true, change: true },
      l,
    );

    expect(html).toContain(`ib-st-awaiting`);
    expect(html).toContain(`${T}.badge.open`);
    expect(html).toContain(`${T}.line.calendar`);
    expect(html).toContain(`data-ib-order-change="f1"`);
    expect(html).toContain(`data-ib-order-cancel="f1"`);
  });

  it("shows a locked order's badge and line without buttons", () => {
    const html = orderCardHtml(
      room,
      { badge: "locked", note: "locked", cancel: false, change: false },
      l,
    );

    expect(html).toContain(`ib-st-idle`);
    expect(html).toContain(`${T}.line.locked`);
    expect(html).not.toContain("data-ib-order");
  });

  it("shows nothing without a state", () => {
    expect(orderCardHtml(room, undefined, l)).toBe("");
  });
});

describe("orderButtonsHtml", () => {
  it("names the room for screen readers and escapes it", () => {
    const html = orderButtonsHtml(
      { id: "f1", name: "<i>Smithy</i>" },
      { cancel: true, change: false },
      l,
    );

    expect(html).toContain(
      `aria-label="${T}.cancelIn {&quot;room&quot;:&quot;&lt;i&gt;Smithy&lt;/i&gt;&quot;}"`,
    );
    expect(html).not.toContain("data-ib-order-change");
  });

  it("is empty with no button to show", () => {
    expect(orderButtonsHtml(room, { cancel: false, change: false }, l)).toBe(
      "",
    );
  });
});
