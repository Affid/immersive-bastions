import { describe, expect, it } from "vitest";
import {
  allowsPayOnCompletion,
  decideOnIssue,
  effectiveTiming,
  ownCoinsUsable,
} from "../../src/domain/payment.ts";

describe("allowsPayOnCompletion", () => {
  it.each(["craft", "harvest"])("allows it for %s, which makes items", (o) => {
    expect(allowsPayOnCompletion(o)).toBe(true);
  });

  it.each(["build", "enlarge", "trade", "recruit", "research", "change"])(
    "refuses it for %s, which can't be held back",
    (o) => {
      expect(allowsPayOnCompletion(o)).toBe(false);
    },
  );
});

describe("effectiveTiming", () => {
  it("keeps pay on completion for orders that make items", () => {
    expect(effectiveTiming("completion", "craft")).toBe("completion");
  });

  it("falls back to pay on issue for other orders", () => {
    expect(effectiveTiming("completion", "enlarge")).toBe("issue");
  });

  it("keeps the other timings as they are", () => {
    expect(effectiveTiming("issue", "craft")).toBe("issue");
    expect(effectiveTiming("gm", "trade")).toBe("gm");
  });
});

describe("decideOnIssue", () => {
  it("needs nothing for a free order", () => {
    expect(
      decideOnIssue({ costGp: 0, timing: "issue", availableCopper: 0 }),
    ).toBe("free");
  });

  it("pays at once when the purses cover it", () => {
    expect(
      decideOnIssue({ costGp: 2, timing: "issue", availableCopper: 200 }),
    ).toBe("pay");
  });

  it("waits for payment when the purses fall short", () => {
    expect(
      decideOnIssue({ costGp: 2, timing: "issue", availableCopper: 199 }),
    ).toBe("await");
  });

  it("defers payment to completion when that's the timing", () => {
    expect(
      decideOnIssue({ costGp: 2, timing: "completion", availableCopper: 0 }),
    ).toBe("defer");
  });

  it("leaves the decision to the GM when that's the timing", () => {
    expect(
      decideOnIssue({ costGp: 2, timing: "gm", availableCopper: 9999 }),
    ).toBe("await");
  });
});

describe("ownCoinsUsable", () => {
  it("lets a present owner pay from their own coins", () => {
    expect(ownCoinsUsable(false, true)).toBe(true);
  });

  it("keeps an away owner's coins out when the table pays from the purse", () => {
    expect(ownCoinsUsable(true, true)).toBe(false);
  });

  it("lets an away owner pay from their coins when the rule is off", () => {
    expect(ownCoinsUsable(true, false)).toBe(true);
  });
});
