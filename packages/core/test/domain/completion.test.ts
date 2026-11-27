import { describe, expect, it } from "vitest";
import {
  planCompletion,
  type Completion,
} from "../../src/domain/completion.ts";
import { createEntry } from "../../src/domain/ledger.ts";

const done: Completion = {
  facilityId: "smithy",
  order: "craft",
  items: [{ uuid: "Compendium.x.Item.sword", quantity: 2 }],
  gold: 0,
  completedAt: 500,
};

describe("planCompletion", () => {
  it("delivers items and gold to the bastion by default", () => {
    expect(planCompletion(done, { target: "bastion" })).toEqual({
      kind: "deliver",
      target: "bastion",
      items: done.items,
      gold: 0,
      key: "smithy@500:craft",
    });
  });

  it("delivers to the owner when that's the setting", () => {
    expect(planCompletion(done, { target: "owner" })).toMatchObject({
      kind: "deliver",
      target: "owner",
    });
  });

  it("leaves results in chat when that's the setting", () => {
    expect(planCompletion(done, { target: "chat" })).toEqual({
      kind: "native",
    });
  });

  it("locks items while their cost waits for completion", () => {
    // Arrange
    const owed = createEntry({
      id: "e1",
      facilityId: "smithy",
      source: "order",
      order: "craft",
      amountGp: 200,
      status: "locked",
      createdAt: 1,
    });

    // Act
    const plan = planCompletion(done, { target: "bastion", owed });

    // Assert
    expect(plan).toEqual({
      kind: "lock",
      batch: { items: done.items, ledgerId: "e1", completedAt: 500 },
      key: "smithy@500:craft",
    });
  });

  it("locks owed items even when results would stay in chat", () => {
    const owed = createEntry({
      id: "e1",
      facilityId: "smithy",
      source: "order",
      order: "craft",
      amountGp: 200,
      status: "locked",
      createdAt: 1,
    });

    expect(planCompletion(done, { target: "chat", owed }).kind).toBe("lock");
  });

  it("has nothing to do for an order without results", () => {
    expect(
      planCompletion(
        { ...done, order: "enlarge", items: [] },
        { target: "bastion" },
      ),
    ).toEqual({ kind: "none" });
  });

  it("delivers sale gold without items", () => {
    expect(
      planCompletion(
        { ...done, order: "trade", items: [], gold: 120 },
        { target: "bastion" },
      ),
    ).toMatchObject({ kind: "deliver", items: [], gold: 120 });
  });
});
