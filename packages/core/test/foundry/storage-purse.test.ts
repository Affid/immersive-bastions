import { describe, expect, it, vi } from "vitest";
import { EMPTY_COINS } from "../../src/domain/money.ts";
import type { DepositPanelState } from "../../src/foundry/deposit-panel.ts";
import { purseCardHtml, wirePurse } from "../../src/foundry/storage-purse.ts";
import { fakeWorld } from "../fakes.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

const S = "immersive-bastions.storage";

const state: DepositPanelState = {
  purse: { ...EMPTY_COINS, gp: 125, sp: 30 },
  held: { ...EMPTY_COINS, gp: 7 },
  canManage: true,
  blocked: false,
};

describe("purseCardHtml", () => {
  it("shows the purse's coins, then a Deposit row and a Take row", () => {
    // Act
    const html = purseCardHtml(state, "Arin Vale", l);

    // Assert
    expect(html).toContain(`${S}.purse`);
    expect(html).toContain('data-ib-guide-link="storage"');
    expect(html).toContain('value="125" readonly');
    expect(html).toContain('data-ib-coins-in="gp" min="0" max="7"');
    expect(html).toContain('data-ib-coins-out="gp" min="0" max="125"');
    expect(html).toContain("data-ib-coins-deposit");
    expect(html).toContain("data-ib-coins-take");
    expect(html).toContain(
      `${S}.depositFrom {&quot;name&quot;:&quot;Arin Vale&quot;}`,
    );
    expect(html).toContain(
      `${S}.takeTo {&quot;name&quot;:&quot;Arin Vale&quot;}`,
    );
    expect(html.indexOf("data-ib-coins-in")).toBeLessThan(
      html.indexOf("data-ib-coins-out"),
    );
  });

  it("explains instead of offering the rows while the owner is away", () => {
    const html = purseCardHtml({ ...state, blocked: true }, "Arin Vale", l);

    expect(html).toContain('value="125" readonly');
    expect(html).toContain(`${S}.awayCoins`);
    expect(html).not.toContain("data-ib-coins-in");
    expect(html).not.toContain("data-ib-coins-out");
  });

  it("shows nothing to someone who doesn't manage the bastion", () => {
    expect(purseCardHtml({ ...state, canManage: false }, "Arin Vale", l)).toBe(
      "",
    );
  });
});

describe("wirePurse", () => {
  it("sends Deposit through the deposit request and Take through takeCoins", async () => {
    // Arrange: each row's button, found by its attribute
    const clicks = new Map<string, () => void>();
    const panel = {
      querySelector: (selector: string) => ({
        disabled: false,
        addEventListener: (_event: string, fn: () => void) => {
          clicks.set(selector, fn);
        },
      }),
      querySelectorAll: () => [],
    };
    const askGm = vi.fn(() => Promise.resolve({ ok: true as const }));
    const deps = { port: fakeWorld().port, askGm, onError: vi.fn() };
    wirePurse(
      panel as unknown as Element,
      { render: vi.fn() },
      { uuid: "Actor.hero" },
      deps,
    );

    // Act
    clicks.get("[data-ib-coins-deposit]")?.();
    clicks.get("[data-ib-coins-take]")?.();
    await Promise.resolve();

    // Assert
    expect(askGm).toHaveBeenCalledWith("deposit", {
      characterUuid: "Actor.hero",
      coins: {},
    });
    expect(askGm).toHaveBeenCalledWith("takeCoins", {
      characterUuid: "Actor.hero",
      coins: {},
    });
  });
});
