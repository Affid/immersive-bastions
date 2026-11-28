import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { overviewPart } from "../../src/foundry/bastion-overview.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import type { TurnDeps } from "../../src/foundry/turn-engine.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

async function setup(withBastion = true) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  if (withBastion) {
    const bastion = await ensureStorage(world, character);
    await bastion.update({ system: { currency: { gp: 40 } } });
  }
  const deps: TurnDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => false,
    canManage: () => true,
    canUserManage: () => true,
    recipients: () => [],
  };
  return { world, character, deps };
}

describe("overviewPart", () => {
  it("shows the turn, the purse with Deposit, and what needs attention", async () => {
    const { character, deps } = await setup();

    const html = overviewPart.html(character, deps, l);

    expect(html).toContain('data-ib-turn="maintain"');
    expect(html).toContain("data-ib-deposit-submit");
    expect(html).toContain("immersive-bastions.bastion.alerts.none");
  });

  it("says so while the bastion isn't set up yet", async () => {
    const { character, deps } = await setup(false);

    expect(overviewPart.html(character, deps, l)).toContain(
      "immersive-bastions.bastion.notReady",
    );
  });

  it("wires the turn and deposit controls inside its panel", async () => {
    // Arrange: a panel with no controls in it
    const { character, deps } = await setup();
    const panel = {
      querySelector: vi.fn(() => null),
      querySelectorAll: vi.fn(() => []),
    };

    // Act
    overviewPart.wire(
      panel as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    // Assert
    expect(panel.querySelector).toHaveBeenCalledWith(
      "[data-ib-turn='maintain']",
    );
    expect(panel.querySelector).toHaveBeenCalledWith(
      "[data-ib-deposit-submit]",
    );
  });
});
