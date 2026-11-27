import { describe, expect, it } from "vitest";
import { OPEN_GATE, orderVeto } from "../../src/domain/gate.ts";

describe("orderVeto", () => {
  it("lets an order through a free facility", () => {
    expect(orderVeto(OPEN_GATE)).toBeUndefined();
  });

  it("blocks a room that waits for payment", () => {
    expect(orderVeto({ ...OPEN_GATE, awaitingPayment: true })).toBe(
      "awaiting-payment",
    );
  });

  it("blocks a room holding locked results", () => {
    expect(orderVeto({ ...OPEN_GATE, lockedBatch: true })).toBe(
      "locked-results",
    );
  });

  it("names the payment first when both apply", () => {
    expect(
      orderVeto({ ...OPEN_GATE, awaitingPayment: true, lockedBatch: true }),
    ).toBe("awaiting-payment");
  });
});
