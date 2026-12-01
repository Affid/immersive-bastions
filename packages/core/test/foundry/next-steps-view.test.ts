import { describe, expect, it } from "vitest";
import type { NextStep } from "../../src/domain/next-steps.ts";
import { stepButtonHtml, stepText } from "../../src/foundry/next-steps-view.ts";

const S = "immersive-bastions.steps";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

const pay: NextStep = {
  kind: "pay",
  facilityId: "f1",
  name: "Smithy <b>",
  order: "craft",
  gp: 25,
  entryId: "e1",
};

describe("stepText", () => {
  it("names the facility, dnd5e's order and the gold", () => {
    expect(stepText(pay, l)).toBe(
      `${S}.pay ${JSON.stringify({
        facility: "Smithy <b>",
        order: "DND5E.FACILITY.Orders.craft.inf",
        gold: "25",
      })}`,
    );
  });

  it("words every kind of step", () => {
    const steps: NextStep[] = [
      { ...pay, kind: "locked" },
      { kind: "held", facilityId: "f", name: "Pub" },
      { kind: "answer", count: 2 },
      { kind: "idle", facilityId: "f", name: "Garden" },
      { kind: "choose" },
      { kind: "busy" },
      { kind: "maintained" },
      { kind: "absent", reason: "out-of-commission" },
    ];

    expect(steps.map((s) => stepText(s, l).split(" ")[0])).toEqual([
      `${S}.locked`,
      `${S}.held`,
      `${S}.answer`,
      `${S}.idle`,
      `${S}.choose`,
      `${S}.busy`,
      `${S}.maintained`,
      `${S}.absent.out-of-commission`,
    ]);
  });
});

describe("stepButtonHtml", () => {
  it("pays the step's entry, naming the facility for screen readers", () => {
    const html = stepButtonHtml(pay, l);

    expect(html).toContain('data-ib-step-pay="e1"');
    expect(html).toContain("Smithy &lt;b&gt;");
    expect(html).not.toContain("<b>");
  });

  it("gives an idle facility an order, an undecided turn Maintain, an event an answer", () => {
    const idle = stepButtonHtml(
      { kind: "idle", facilityId: "f2", name: "Garden" },
      l,
    );
    const choose = stepButtonHtml({ kind: "choose" }, l);
    const answer = stepButtonHtml({ kind: "answer", count: 1 }, l);

    expect(idle).toContain('data-ib-step-order="f2"');
    expect(choose).toContain("data-ib-step-maintain");
    expect(answer).toContain("data-ib-step-answer");
  });

  it("has no button where there is nothing to do", () => {
    const quiet: NextStep[] = [
      { kind: "busy" },
      { kind: "maintained" },
      { kind: "held", facilityId: "f", name: "Pub" },
      { kind: "absent", reason: "away" },
    ];

    expect(quiet.map((s) => stepButtonHtml(s, l))).toEqual(["", "", "", ""]);
  });
});
