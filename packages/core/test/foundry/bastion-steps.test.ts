import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { BastionSummary } from "../../src/domain/next-steps.ts";
import { stepsHtml, wireSteps } from "../../src/foundry/bastion-steps.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}(${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")})`
    : key;

const summary: BastionSummary = {
  facilities: [
    {
      id: "f1",
      name: "Smithy",
      special: true,
      status: "working",
      order: "craft",
      daysLeft: 4,
      orders: 1,
    },
  ],
  steps: [
    {
      kind: "pay",
      facilityId: "f2",
      name: "Laboratory",
      order: "craft",
      gp: 25,
      entryId: "e1",
    },
    { kind: "idle", facilityId: "f3", name: "Garden" },
  ],
  counts: {
    working: 1,
    idle: 1,
    awaiting: 1,
    locked: 0,
    disabled: 0,
    unbuilt: 0,
  },
  mode: "orders",
  choices: 0,
  turn: 3,
  purse: { pp: 0, gp: 140, ep: 0, sp: 0, cp: 0 },
};

describe("stepsHtml", () => {
  it("lists the next steps with their buttons, then the facilities at work", () => {
    // Act
    const html = stepsHtml(summary, l);

    // Assert
    expect(html).toContain("immersive-bastions.steps.title");
    expect(html).toContain('data-ib-guide-link="bastion"');
    expect(html).toContain('data-ib-step-pay="e1"');
    expect(html).toContain('data-ib-step-order="f3"');
    expect(html).toContain(
      "immersive-bastions.steps.working(facility=Smithy,order=DND5E.FACILITY.Orders.craft.inf,days=4)",
    );
    expect(html).toContain("immersive-bastions.steps.nothing");
    expect(html.indexOf("data-ib-step-order")).toBeLessThan(
      html.indexOf("steps.working"),
    );
  });

  it("lets a step's text wrap beside its button", () => {
    // Act
    const html = stepsHtml(summary, l);

    // Assert
    expect(html).toMatch(/<li><span class="ib-grow">[^<]*<\/span><button/);
    expect(html).not.toContain("<li><span>");
  });
});

describe("stepsHtml with open orders (PLAN-PLAY-FIXES.md 6)", () => {
  it("puts an open order's buttons where the chip was", () => {
    const html = stepsHtml(summary, l, (id) =>
      id === "f1" ? '<span data-ib-order-cancel="f1"></span>' : "",
    );

    expect(html).toContain('data-ib-order-cancel="f1"');
    expect(html).not.toContain("immersive-bastions.steps.nothing");
  });
});

describe("wireSteps", () => {
  type Click = (event: { target: unknown }) => void;

  function setup() {
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world);
    const clicks: Click[] = [];
    const choices = { scrollIntoView: vi.fn() };
    const panel = {
      addEventListener: (_t: string, fn: Click) => clicks.push(fn),
      querySelector: (s: string) =>
        s === "[data-ib-choices]" ? choices : null,
    };
    const askGm = vi.fn(() => Promise.resolve({ ok: true as const }));
    const deps = {
      port: world.port,
      askGm,
      onError: vi.fn(),
      settings: () => DEFAULT_SETTINGS,
    };
    const app = { render: vi.fn() };
    wireSteps(panel as never, app, character, deps);
    const click = (dataset: Record<string, string>) => {
      const button = { dataset, disabled: false };
      for (const fn of clicks) fn({ target: { closest: () => button } });
    };
    return { character, facility, click, askGm, choices, app };
  }

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("pays through the GM's client and asks for Maintain", async () => {
    // Arrange
    const ctx = setup();

    // Act
    ctx.click({ ibStepPay: "e1" });
    ctx.click({ ibStepMaintain: "" });
    await flush();

    // Assert
    expect(ctx.askGm).toHaveBeenCalledWith("settleEntry", {
      characterUuid: ctx.character.uuid,
      entryId: "e1",
      how: "pay",
    });
    expect(ctx.askGm).toHaveBeenCalledWith("maintain", {
      characterUuid: ctx.character.uuid,
    });
    expect(ctx.app.render).toHaveBeenCalled();
  });

  it("orders through dnd5e's own use and goes to the events to answer", () => {
    const ctx = setup();
    const use = vi.fn(() => Promise.resolve());
    Object.assign(ctx.facility, { use });

    ctx.click({ ibStepOrder: ctx.facility.id });
    ctx.click({ ibStepAnswer: "" });

    expect(use).toHaveBeenCalledWith({ chooseActivity: true });
    expect(ctx.choices.scrollIntoView).toHaveBeenCalled();
  });
});
