import { describe, expect, it } from "vitest";
import { PRESENT } from "../../src/domain/turn-mode.ts";
import { turnPanelHtml } from "../../src/foundry/sheet-controls.ts";

const l = (key: string) => key.split(".").pop() ?? key;

describe("turnPanelHtml", () => {
  it("offers Maintain on an undecided turn to whoever manages the bastion", () => {
    const html = turnPanelHtml(
      {
        mode: "undecided",
        presence: PRESENT,
        walled: false,
        canManage: true,
        isGM: false,
      },
      l,
    );

    expect(html).toContain('data-ib-turn="maintain"');
    expect(html).toContain('data-ib-presence="outOfCommission" disabled');
    expect(html).not.toContain('data-ib-presence="away" disabled');
  });

  it("offers no Maintain once the turn is decided, and no toggles to others", () => {
    const html = turnPanelHtml(
      {
        mode: "orders",
        presence: { ...PRESENT, away: true },
        walled: false,
        canManage: false,
        isGM: false,
      },
      l,
    );

    expect(html).not.toContain("data-ib-turn");
    expect(html).toContain('data-ib-presence="away" checked disabled');
  });
});

describe("the walls toggle", () => {
  it("is shown to a GM only", () => {
    const state = {
      mode: "orders" as const,
      presence: PRESENT,
      walled: true,
      canManage: true,
    };

    expect(turnPanelHtml({ ...state, isGM: true }, l)).toContain(
      "data-ib-walled checked",
    );
    expect(turnPanelHtml({ ...state, isGM: false }, l)).not.toContain(
      "data-ib-walled",
    );
  });
});
