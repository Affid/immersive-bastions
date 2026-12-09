import { describe, expect, it } from "vitest";
import { PRESENT } from "../../src/domain/turn-mode.ts";
import { placeOf, turnPanelHtml } from "../../src/foundry/turn-panel.ts";

const l = (key: string) => key.split(".").slice(-2).join(".");

const state = {
  id: "a1",
  name: "Seren",
  mode: "undecided" as const,
  presence: PRESENT,
  walled: false,
  canManage: true,
  isGM: false,
  purseOnly: true,
};

describe("turnPanelHtml", () => {
  it("explains Orders and Maintain and offers Maintain on an undecided turn", () => {
    // Act
    const html = turnPanelHtml(state, l);

    // Assert
    expect(html).toContain("panel.ordersHint");
    expect(html).toContain("panel.maintainHint");
    expect(html).toContain('data-ib-guide-link="turns"');
    expect(html).toContain('data-ib-turn="maintain"');
    expect(html).not.toContain("ib-on");
  });

  it("marks the turn's choice and offers no Maintain once decided", () => {
    const orders = turnPanelHtml({ ...state, mode: "orders" }, l);
    const maintained = turnPanelHtml({ ...state, mode: "maintain" }, l);

    expect(orders).not.toContain("data-ib-turn");
    expect(orders).toMatch(/ib-choice ib-on" data-ib-choice="orders"/);
    expect(maintained).toMatch(/ib-choice ib-on" data-ib-choice="maintain"/);
  });

  it("asks where the owner is in plain words, with the hint for the place chosen", () => {
    // Act
    const html = turnPanelHtml(
      { ...state, presence: { ...PRESENT, away: true, canCommunicate: true } },
      l,
    );

    // Assert
    expect(html).toContain("panel.where");
    expect(html).toContain('name="ib-place-a1"');
    expect(html).toContain('data-ib-place="touch" checked');
    expect(html).not.toContain('data-ib-place="home" checked');
    expect(html).toContain("placeHint.touchPurse");
  });

  it("locks the places for others and leaves the GM's toggles to the GM", () => {
    const player = turnPanelHtml({ ...state, canManage: false }, l);
    const gm = turnPanelHtml({ ...state, isGM: true, walled: true }, l);

    expect(player).toContain('data-ib-place="home" checked disabled');
    expect(player).not.toContain("data-ib-presence");
    expect(player).not.toContain("data-ib-walled");
    expect(gm).toContain('data-ib-presence="outOfCommission"');
    expect(gm).toContain("data-ib-walled checked");
  });
});

describe("a bastion that travels, on the Where card", () => {
  it("says where it travels, or only that it does, and nothing while still", () => {
    // Act
    const known = turnPanelHtml({ ...state, travel: "Sharn <b>" }, l);
    const unknown = turnPanelHtml({ ...state, travel: "" }, l);
    const still = turnPanelHtml(state, l);

    // Assert
    expect(known).toContain("<p>panel.travelling</p>");
    expect(unknown).toContain("<p>panel.travellingSomewhere</p>");
    expect(still).not.toContain("panel.travelling");
  });
});

describe("placeOf", () => {
  it("reads the owner's place from the presence flags", () => {
    expect(placeOf(PRESENT)).toBe("home");
    expect(placeOf({ ...PRESENT, away: true, canCommunicate: true })).toBe(
      "touch",
    );
    expect(placeOf({ ...PRESENT, away: true })).toBe("cut");
  });
});

describe("an open Maintain (PLAN-PLAY-FIXES.md 6)", () => {
  it("shows Open, says when it locks and offers Give orders instead", () => {
    const html = turnPanelHtml(
      { ...state, mode: "maintain", maintainOpen: true },
      l,
    );

    expect(html).toContain("badge.open");
    expect(html).toContain("maintain.line");
    expect(html).toContain('data-ib-turn="back"');
  });

  it("offers no take back to whoever can't manage it", () => {
    const html = turnPanelHtml(
      { ...state, mode: "maintain", maintainOpen: true, canManage: false },
      l,
    );

    expect(html).toContain("badge.open");
    expect(html).not.toContain('data-ib-turn="back"');
  });

  it("shows nothing more once Maintain locked", () => {
    const html = turnPanelHtml({ ...state, mode: "maintain" }, l);

    expect(html).not.toContain("badge.open");
  });
});
