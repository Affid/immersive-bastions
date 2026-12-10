import { describe, expect, it, vi } from "vitest";
import {
  createEntry,
  transition,
  type LedgerEntry,
} from "../../src/domain/ledger.ts";
import {
  askCancel,
  cancelHtml,
  type CancelQuestion,
} from "../../src/foundry/order-cancel-ask.ts";
import type { OrderLine } from "../../src/foundry/order-open.ts";

const T = "immersive-bastions.orderChange";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

const awaiting = (): LedgerEntry =>
  createEntry({
    id: "e1",
    facilityId: "f1",
    source: "order",
    order: "craft",
    amountGp: 15,
    status: "awaiting",
    createdAt: 1,
  });

const paid = (paidFrom?: number): LedgerEntry => ({
  ...transition(awaiting(), "paid", 2, "Actor.hero"),
  ...(paidFrom === undefined ? {} : { paidFrom }),
});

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

const ask = (extra: Partial<CancelQuestion> = {}): CancelQuestion => ({
  line: line(),
  isGM: false,
  owner: "Arin Vale",
  ...extra,
});

describe("cancelHtml", () => {
  it("names the order and says nothing was made yet", () => {
    expect(cancelHtml(ask(), l)).toBe(
      `<p>DND5E.FACILITY.Orders.craft.present: Longsword. ${T}.ask.fresh</p>`,
    );
  });

  it("tells the owner where a paid order's gold goes back", () => {
    const html = cancelHtml(ask({ line: line({ entry: paid(1000) }) }), l);

    expect(html).toContain(
      `${T}.ask.back {&quot;gold&quot;:&quot;15&quot;,&quot;mine&quot;:&quot;10&quot;,&quot;purse&quot;:&quot;5&quot;,&quot;name&quot;:&quot;Arin Vale&quot;}`,
    );
  });

  it("says all of it goes to the purse, or all to the owner's coins", () => {
    const purse = cancelHtml(ask({ line: line({ entry: paid() }) }), l);
    const mine = cancelHtml(ask({ line: line({ entry: paid(1500) }) }), l);

    expect(purse).toContain(`${T}.ask.backPurse`);
    expect(mine).toContain(`${T}.ask.backOwner`);
  });

  it("says nothing of money for an order not paid yet", () => {
    expect(cancelHtml(ask({ line: line({ entry: awaiting() }) }), l)).toBe(
      cancelHtml(ask(), l),
    );
  });

  it("gives a GM the refund tick, on until the order made progress", () => {
    const fresh = cancelHtml(
      ask({ isGM: true, line: line({ entry: paid() }) }),
      l,
    );
    const begun = cancelHtml(
      ask({ isGM: true, line: line({ entry: paid(), done: 2 }) }),
      l,
    );

    expect(fresh).toContain(`name="refund" checked`);
    expect(begun).toContain(`name="refund">`);
    expect(begun).toContain(
      `${T}.ask.progress {&quot;done&quot;:&quot;2&quot;`,
    );
  });

  it("escapes the names it shows", () => {
    const html = cancelHtml(ask({ line: line({ item: "<b>x</b>" }) }), l);

    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>");
  });
});

interface ButtonSpec {
  readonly action: string;
  readonly callback?: (event: unknown, button: unknown) => unknown;
}

/** Foundry's dialog, pressing the button with this action. */
const press = (action: string, refund?: boolean) =>
  vi.fn((options: object): Promise<unknown> => {
    const { buttons } = options as { buttons: readonly ButtonSpec[] };
    const button = buttons.find((b) => b.action === action);
    const box = refund === undefined ? null : { checked: refund };
    const form = { querySelector: () => box };
    return Promise.resolve(button?.callback?.({}, { form }) ?? action);
  });

describe("askCancel", () => {
  it("cancels with the GM's refund choice", async () => {
    const wait = press("cancel", false);

    const answer = await askCancel(ask({ isGM: true }), l, wait);

    expect(answer).toEqual({ refund: false });
    expect(wait.mock.calls[0]?.[0]).toMatchObject({
      window: { title: `${T}.ask.title {"room":"Smithy"}` },
      position: { width: 480 },
      modal: true,
    });
  });

  it("cancels with no refund choice when there is no tick", async () => {
    expect(await askCancel(ask(), l, press("cancel"))).toEqual({
      refund: null,
    });
  });

  it("keeps the order on Keep, on close, and with no dialog", async () => {
    expect(await askCancel(ask(), l, press("keep"))).toBeNull();
    expect(await askCancel(ask(), l, () => Promise.resolve(null))).toBeNull();
    expect(await askCancel(ask(), l, undefined)).toBeNull();
  });
});
