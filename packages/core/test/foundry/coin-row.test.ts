import { describe, expect, it, vi } from "vitest";
import { EMPTY_COINS } from "../../src/domain/money.ts";
import {
  coinFieldsHtml,
  coinsShownHtml,
  wireCoinRow,
} from "../../src/foundry/coin-row.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import { fakeWorld } from "../fakes.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

describe("coinsShownHtml", () => {
  it("shows each coin's count by dnd5e's coin icon, as the sheet's coin row does", () => {
    // Act
    const html = coinsShownHtml({ ...EMPTY_COINS, gp: 125, cp: 3 }, "Purse", l);

    // Assert
    expect(html).toContain(
      '<section class="currency" role="group" aria-label="Purse">',
    );
    expect(html).toContain(
      '<i class="currency gp" data-tooltip="DND5E.CurrencyGP" inert></i>',
    );
    expect(html).toContain(
      'value="125" readonly aria-label="DND5E.CurrencyGP"',
    );
    expect(html).toContain('value="0" readonly aria-label="DND5E.CurrencyPP"');
    expect(html.match(/<input/g)).toHaveLength(5);
  });
});

describe("coinFieldsHtml", () => {
  it("draws a number field per coin, capped at what there is", () => {
    const html = coinFieldsHtml(
      "data-ib-coins-in",
      { ...EMPTY_COINS, gp: 40.7 },
      "Deposit from <Arin>",
      l,
    );

    expect(html).toContain('aria-label="Deposit from &lt;Arin&gt;"');
    expect(html).toContain(
      'type="number" data-ib-coins-in="gp" min="0" max="40" step="1" placeholder="0" aria-label="DND5E.CurrencyGP"',
    );
    expect(html).toContain('data-ib-coins-in="cp" min="0" max="0"');
  });
});

interface FakeInput {
  value: string;
  getAttribute(name: string): string | null;
}

function input(attr: string, coin: string, value: string): FakeInput {
  return { value, getAttribute: (name) => (name === attr ? coin : null) };
}

function rowPanel(attr: string, values: Record<string, string>) {
  const inputs = Object.entries(values).map(([d, v]) => input(attr, d, v));
  let click: (() => void) | undefined;
  const button = {
    disabled: false,
    addEventListener: (_event: string, fn: () => void) => {
      click = fn;
    },
  };
  return {
    inputs,
    button,
    click: () => click?.(),
    querySelector: (selector: string) =>
      selector === "[data-ib-go]" ? button : null,
    querySelectorAll: (selector: string) =>
      selector === `[${attr}]` ? inputs : [],
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(answer: Promise<GmAnswer>) {
  const world = fakeWorld();
  const panel = rowPanel("data-ib-coins-in", { gp: "40", sp: "" });
  const deps = {
    port: world.port,
    askGm: vi.fn(() => answer),
    onError: vi.fn(),
  };
  const app = { render: vi.fn() };
  wireCoinRow(
    panel as unknown as Element,
    {
      field: "data-ib-coins-in",
      submit: "[data-ib-go]",
      action: "deposit",
      outcome: "k",
    },
    app,
    { uuid: "Actor.hero" },
    deps,
  );
  return { world, panel, deps, app };
}

describe("wireCoinRow", () => {
  it("sends the typed counts for the character, clears them and reports the outcome", async () => {
    // Arrange
    const ctx = setup(Promise.resolve({ ok: true, value: "deposited" }));

    // Act
    ctx.panel.click();
    await flush();

    // Assert
    expect(ctx.deps.askGm).toHaveBeenCalledWith("deposit", {
      characterUuid: "Actor.hero",
      coins: { gp: "40", sp: "" },
    });
    expect(ctx.panel.inputs.map((i) => i.value)).toEqual(["", ""]);
    expect(ctx.world.notices).toEqual([
      { level: "info", message: "k.deposited" },
    ]);
    expect(ctx.app.render).toHaveBeenCalled();
    expect(ctx.panel.button.disabled).toBe(false);
  });

  it("keeps the button off while the request is on its way", () => {
    const ctx = setup(new Promise<GmAnswer>(() => undefined));

    ctx.panel.click();

    expect(ctx.panel.button.disabled).toBe(true);
  });

  it("reports an error and lets the button be pressed again", async () => {
    const failure = new Error("lost");
    const ctx = setup(Promise.reject(failure));

    ctx.panel.click();
    await flush();

    expect(ctx.deps.onError).toHaveBeenCalledWith(failure);
    expect(ctx.panel.button.disabled).toBe(false);
  });

  it("does nothing without its button", () => {
    const deps = { port: fakeWorld().port, askGm: vi.fn(), onError: vi.fn() };
    const panel = { querySelector: () => null, querySelectorAll: () => [] };

    wireCoinRow(
      panel as unknown as Element,
      { field: "x", submit: "y", action: "a", outcome: "k" },
      { render: vi.fn() },
      { uuid: "Actor.hero" },
      deps,
    );

    expect(deps.askGm).not.toHaveBeenCalled();
  });
});
