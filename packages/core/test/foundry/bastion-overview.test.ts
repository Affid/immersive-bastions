import { describe, expect, it, vi } from "vitest";
import { recordFor } from "../../src/domain/order-record.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { overviewPart } from "../../src/foundry/bastion-overview.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import type { TurnDeps } from "../../src/foundry/turn-engine.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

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

  it("lists a visiting caster among what needs attention", async () => {
    // Arrange
    const { world, character, deps } = await setup();
    character.addItem({
      _id: "circleRoom000001",
      name: "Circle",
      type: "facility",
      system: {
        type: { value: "special", subtype: "teleportationCircle" },
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
        disabled: false,
      },
    });
    const bastion = world.actors.find((a) => a.type === "group");
    await bastion?.setFlag("immersive-bastions", "visits", {
      circleRoom000001: { daysLeft: 7 },
    });

    // Act
    const html = overviewPart.html(character, deps, l);

    // Assert
    expect(html).toContain("immersive-bastions.bastion.alerts.visit");
    expect(html).toContain("&quot;room&quot;:&quot;Circle&quot;");
    expect(html).toContain("&quot;days&quot;:&quot;7&quot;");
    expect(html).not.toContain("immersive-bastions.bastion.alerts.none");
  });

  it("says so while the bastion isn't set up yet", async () => {
    const { character, deps } = await setup(false);

    expect(overviewPart.html(character, deps, l)).toContain(
      "immersive-bastions.bastion.notReady",
    );
  });

  it("sends a character with no facilities to the Facilities tab, as nothing waits for a GM (docs/PLAN.md 13, item 354)", () => {
    // Arrange: a bastion actor comes with the first facility
    const world = fakeWorld();
    const character = new FakeActor({ name: "Newcomer", type: "character" });

    // Act
    const html = overviewPart.html(
      character,
      { port: world.port } as unknown as Parameters<
        typeof overviewPart.html
      >[1],
      l,
    );

    // Assert
    expect(html).toContain("immersive-bastions.bastion.noFacilities");
    expect(html).not.toContain("immersive-bastions.bastion.notReady");
  });

  it("wires the turn and deposit controls inside its panel", async () => {
    // Arrange: a panel with no controls in it
    const { character, deps } = await setup();
    const panel = {
      querySelector: vi.fn(() => null),
      querySelectorAll: vi.fn(() => []),
      addEventListener: vi.fn(),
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
    expect(panel.addEventListener).toHaveBeenCalledWith(
      "click",
      expect.any(Function),
    );
  });

  it("starts with the next steps when the entry hands over the bastion's state", async () => {
    // Arrange
    const { character, deps } = await setup();
    const withState = {
      ...deps,
      bastionState: () => ({
        facilities: [],
        mode: "undecided" as const,
        choices: 0,
        turn: 1,
        purse: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
      }),
    };

    // Act
    const html = overviewPart.html(character, withState, (k) => k);

    // Assert
    expect(html).toContain("immersive-bastions.steps.title");
    expect(html).toContain("data-ib-step-maintain");
    expect(html.indexOf("data-ib-step-maintain")).toBeLessThan(
      html.indexOf("data-ib-turn"),
    );
  });

  it("sums up the last bastion turn under this one", async () => {
    // Arrange
    const { world, character, deps } = await setup();
    const bastion = world.actors.find((a) => a.type === "group");
    await bastion?.setFlag("immersive-bastions", "turnLog", {
      "3": {
        turn: 3,
        at: 0,
        days: 7,
        mode: "maintain",
        completed: [],
        delivered: [],
        gold: { in: 0, out: 0 },
      },
    });

    // Act
    const html = overviewPart.html(character, deps, l);

    // Assert
    expect(html).toContain("immersive-bastions.bastion.history.last");
    expect(html).toContain('data-ib-show-tab="history"');
  });

  it("has no last bastion turn before one is recorded", async () => {
    const { character, deps } = await setup();

    const html = overviewPart.html(character, deps, l);

    expect(html).not.toContain('data-ib-show-tab="history"');
  });
});

describe("the Overview's open orders and Maintain (PLAN-PLAY-FIXES.md 6)", () => {
  it("offers Change and Cancel on an open order in the next steps", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "smithy", {
      progress: { value: 0, max: 7, order: "craft", paid: true },
    });
    const bastion = await ensureStorage(world, character);
    const record = recordFor(
      {
        order: "craft",
        days: 7,
        craftItem: null,
        quantity: 1,
        buildingSize: null,
        size: "",
        special: true,
        trade: null,
      },
      { entryId: null, costGp: 0, recruit: null, issuedAt: 1, by: "player1" },
    );
    await bastion.setFlag(
      "immersive-bastions",
      `orderRecords.${facility.id}`,
      record,
    );
    const { deps } = await setup(false);
    const withState = {
      ...deps,
      port: world.port,
      bastionState: () => ({
        facilities: [
          {
            id: facility.id,
            name: facility.name,
            special: true,
            status: "working" as const,
            order: "craft",
            daysLeft: 7,
            orders: 1,
          },
        ],
        mode: "orders" as const,
        choices: 0,
        turn: 1,
        purse: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
      }),
    };

    // Act
    const html = overviewPart.html(character, withState, l);

    // Assert
    expect(html).toContain(`data-ib-order-change="${facility.id}"`);
    expect(html).toContain(`data-ib-order-cancel="${facility.id}"`);
  });

  it("shows an open Maintain with Give orders instead", async () => {
    const { world, character, deps } = await setup();
    const bastion = world.port
      .groupActors()
      .find((a) => a.name.includes(character.name));
    await bastion?.setFlag("immersive-bastions", "turnRecord", {
      mode: "maintain",
      eventRolled: false,
      idleTurns: 0,
    });

    const html = overviewPart.html(character, deps, l);

    expect(html).toContain('data-ib-turn="back"');
  });
});
