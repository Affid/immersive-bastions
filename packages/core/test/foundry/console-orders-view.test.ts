import { describe, expect, it } from "vitest";
import {
  ordersBadgeHtml,
  ordersHtml,
  type RowOrders,
} from "../../src/foundry/console-orders-view.ts";
import type { OrderLine } from "../../src/foundry/order-open.ts";

const T = "immersive-bastions.orderChange.console";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

const line = (extra: Partial<OrderLine> = {}): OrderLine => ({
  facilityId: "f1",
  room: "Smithy",
  order: "craft",
  item: "Longsword",
  done: 0,
  max: 10,
  open: true,
  ...extra,
});

const orders = (extra: Partial<RowOrders> = {}): RowOrders => ({
  lines: [line()],
  changeOrders: true,
  open: 1,
  locked: 0,
  ...extra,
});

describe("ordersBadgeHtml", () => {
  it("counts what is open while owners may change orders", () => {
    expect(ordersBadgeHtml(orders({ open: 2 }), l)).toContain(
      `${T}.open {&quot;count&quot;:&quot;2&quot;}`,
    );
  });

  it("shows no badge with nothing open, or with the setting off", () => {
    expect(ordersBadgeHtml(orders({ open: 0 }), l)).toBe("");
    expect(ordersBadgeHtml(orders({ changeOrders: false }), l)).toBe("");
    expect(ordersBadgeHtml(undefined, l)).toBe("");
  });
});

describe("ordersHtml", () => {
  it("lists each order with its days, its state and Cancel", () => {
    const html = ordersHtml("Actor.a", "Arin", orders(), l);

    expect(html).toContain("<td>Smithy</td>");
    expect(html).toContain(
      "<td>DND5E.FACILITY.Orders.craft.inf: Longsword</td>",
    );
    expect(html).toContain("<td>0\u00a0/\u00a010</td>");
    expect(html).toContain("immersive-bastions.orderChange.badge.open");
    expect(html).toContain(
      'data-ib-order-cancel="f1" data-ib-order-uuid="Actor.a"',
    );
  });

  it("offers Lock for open orders and Unlock for locked ones", () => {
    const open = ordersHtml("Actor.a", "Arin", orders(), l);
    const locked = ordersHtml(
      "Actor.a",
      "Arin",
      orders({ lines: [line({ open: false })], open: 0, locked: 1 }),
      l,
    );

    expect(open).toContain('data-ib-orders-lock="Actor.a"');
    // The row already names the character: a short label that fits.
    expect(open).toContain(`${T}.lock</button>`);
    expect(locked).toContain(`${T}.unlock</button>`);
    expect(open).not.toContain("data-ib-orders-unlock");
    expect(locked).toContain('data-ib-orders-unlock="Actor.a"');
    expect(locked).toContain("immersive-bastions.orderChange.badge.locked");
  });

  it("leaves out states, Lock and Unlock with the setting off", () => {
    const html = ordersHtml(
      "Actor.a",
      "Arin",
      orders({ changeOrders: false, locked: 1 }),
      l,
    );

    expect(html).not.toContain("badge.open");
    expect(html).not.toContain("data-ib-orders-");
    expect(html).toContain("data-ib-order-cancel");
  });

  it("shows nothing with no orders and nothing to lock", () => {
    expect(
      ordersHtml("Actor.a", "Arin", orders({ lines: [], open: 0 }), l),
    ).toBe("");
    expect(ordersHtml("Actor.a", "Arin", undefined, l)).toBe("");
  });

  it("escapes names", () => {
    const html = ordersHtml(
      "Actor.a",
      "<b>A</b>",
      orders({ lines: [line({ room: "<i>S</i>", item: "" })] }),
      l,
    );

    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<i>S");
    expect(html).toContain("<td>DND5E.FACILITY.Orders.craft.inf</td>");
  });
});
