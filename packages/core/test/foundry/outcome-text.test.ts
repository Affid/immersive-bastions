import { describe, expect, it } from "vitest";
import type { RoomOutcome } from "../../src/domain/forecast.ts";
import { outcomeText } from "../../src/foundry/outcome-text.ts";

const M = "immersive-bastions";
const T = `${M}.console`;

/** Shows each key with its data, so the tests see what was asked for. */
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}[${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")}]`
    : key;

describe("outcomeText", () => {
  const cases: [RoomOutcome, string][] = [
    [
      { kind: "awaiting", order: "craft" },
      `${T}.outcome.awaiting[order=DND5E.FACILITY.Orders.craft.inf]`,
    ],
    [{ kind: "repair", paused: "" }, `${T}.outcome.repair`],
    [
      { kind: "repair", paused: "trade" },
      `${T}.outcome.repairPaused[order=DND5E.FACILITY.Orders.trade.inf]`,
    ],
    [{ kind: "idle", maintain: true }, `${T}.outcome.idleMaintain`],
    [{ kind: "idle", maintain: false }, `${T}.outcome.idle`],
    [
      { kind: "progress", order: "research", daysLeft: 3 },
      `${T}.outcome.progress[order=DND5E.FACILITY.Orders.research.inf,days=3]`,
    ],
    [
      { kind: "complete", order: "enlarge", items: [], gold: 0, owedGp: 0 },
      `${T}.outcome.complete[order=DND5E.FACILITY.Orders.enlarge.inf]`,
    ],
    // Progress with no order named, as a hand-set facility can have
    // (docs/PLAN.md 13, item 354): a plain word, not dnd5e's missing key
    [
      { kind: "awaiting", order: "" },
      `${T}.outcome.awaiting[order=${T}.anOrder]`,
    ],
    [
      { kind: "progress", order: "", daysLeft: 2 },
      `${T}.outcome.progress[order=${T}.anOrder,days=2]`,
    ],
  ];

  it.each(cases)("describes %o", (outcome, text) => {
    expect(outcomeText(outcome, l)).toBe(text);
  });

  it("lists what a finished order hands over, and what it waits for", () => {
    // Arrange
    const outcome: RoomOutcome = {
      kind: "complete",
      order: "craft",
      items: [{ name: "Longsword", quantity: 2 }],
      gold: 15,
      owedGp: 40,
    };

    // Act
    const text = outcomeText(outcome, l);

    // Assert
    expect(text).toBe(
      `${T}.outcome.completeWith[order=DND5E.FACILITY.Orders.craft.inf,result=${T}.item[quantity=2,name=Longsword], 15 ${M}.coins.gp] ${T}.outcome.owed[gold=40]`,
    );
  });
});
