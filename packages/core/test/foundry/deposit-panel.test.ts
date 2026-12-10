import { describe, expect, it, vi } from "vitest";
import { EMPTY_COINS } from "../../src/domain/money.ts";
import {
  depositPanelHtml,
  formatCoins,
} from "../../src/foundry/deposit-panel.ts";
import { stubNumberFormat } from "../fakes.ts";

const l = (key: string) => key.split(".").pop() ?? key;
const held = { ...EMPTY_COINS, gp: 25, sp: 3 };
const purse = { ...EMPTY_COINS, pp: 1, gp: 30 };

describe("formatCoins", () => {
  it("lists the coins there are, largest first", () => {
    expect(formatCoins(purse, l)).toBe("1 pp, 30 gp");
  });

  it("writes large amounts with thousands separators", () => {
    stubNumberFormat();
    const text = formatCoins({ ...EMPTY_COINS, gp: 12500 }, l);
    vi.unstubAllGlobals();

    expect(text).toBe("12,500 gp");
  });

  it("says 0 gp for an empty purse", () => {
    expect(formatCoins(EMPTY_COINS, l)).toBe("0 gp");
  });
});

describe("depositPanelHtml", () => {
  it("shows the purse and a field per coin, capped at what the character holds", () => {
    const html = depositPanelHtml(
      { purse, held, canManage: true, blocked: false },
      l,
    );

    expect(html).toContain("1 pp, 30 gp");
    expect(html).toContain('data-ib-guide-link="money"');
    expect(html).toContain('data-ib-deposit="gp" min="0" max="25"');
    expect(html).toContain('data-ib-deposit="sp" min="0" max="3"');
    expect(html).toContain("data-ib-deposit-submit");
  });

  it("keeps Deposit beside the coin fields, which wrap among themselves", () => {
    const html = depositPanelHtml(
      { purse, held, canManage: true, blocked: false },
      l,
    );

    expect(html).toMatch(
      /<div class="ib-row"><div class="ib-coins ib-grow">(<label>[^]*?<\/label>){5}<\/div><button [^>]*data-ib-deposit-submit/,
    );
  });

  it("explains instead of offering the form while the owner is away", () => {
    const html = depositPanelHtml(
      { purse, held, canManage: true, blocked: true },
      l,
    );

    expect(html).toContain("1 pp, 30 gp");
    expect(html).toContain("awayNote");
    expect(html).not.toContain("data-ib-deposit");
  });

  it("opens the Storage tab from its Storage button, even while away", () => {
    // Act
    const html = depositPanelHtml(
      { purse, held, canManage: true, blocked: true },
      l,
    );

    // Assert
    expect(html).toContain('data-ib-show-tab="storage"');
    expect(html).toContain("</i> storage</button>");
    expect(html).not.toContain("generalStorage");
  });

  it("shows nothing to someone who doesn't manage the bastion", () => {
    expect(
      depositPanelHtml({ purse, held, canManage: false, blocked: false }, l),
    ).toBe("");
  });

  it("escapes the localized text", () => {
    const html = depositPanelHtml(
      { purse, held, canManage: true, blocked: true },
      () => "<b>",
    );

    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;b&gt;");
  });
});
