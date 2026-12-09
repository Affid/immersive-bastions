import { describe, expect, it, vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import {
  choiceCloser,
  eventAnswerAction,
  eventDeps,
  eventRoller,
  settleHooks,
} from "../../src/foundry/event-wiring.ts";
import { refused } from "../../src/foundry/gm-request.ts";
import type { GmServices } from "../../src/foundry/gm-services.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

async function setup() {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  const gmState = memoryGmState();
  await gmState.update(bastion.id, { turn: 6, walled: true });
  const services = {
    rollEvent: vi.fn(() => Promise.resolve("treasure")),
    closeChoices: vi.fn(() => Promise.resolve()),
    closeTrainings: vi.fn(() => Promise.resolve()),
    closeTheater: vi.fn(() => Promise.resolve()),
    answerChoice: vi.fn(() => Promise.resolve({ ok: true, value: "sent" })),
    eventSettled: vi.fn(() => Promise.resolve()),
    visitorsAttacked: vi.fn(() => Promise.resolve()),
  };
  const env = {
    port: world.port,
    gmState,
    services: () => Promise.resolve(services as unknown as GmServices),
    recipients: () => [],
    gmIds: () => ["gm1"],
    isGM: () => true,
    onError: vi.fn(),
    userOwns: (userId: string) => userId === "player1",
  };
  return { world, character, bastion, env, services };
}

const settings = () => DEFAULT_SETTINGS;

describe("eventDeps", () => {
  it("reads the GM's turn count and walls for the bastion", async () => {
    // Arrange
    const { bastion, env } = await setup();

    // Act
    const deps = eventDeps(env, settings);

    // Assert
    expect(deps.turnOf(bastion)).toBe(6);
    expect(deps.walled?.(bastion)).toBe(true);
  });
});

describe("an attack", () => {
  it("sends the bastion's visitors away through the GM's services", async () => {
    // Arrange
    const { character, bastion, env, services } = await setup();

    // Act
    await eventDeps(env, settings).onAttack?.(character, bastion, 5);

    // Assert
    expect(services.visitorsAttacked).toHaveBeenCalledWith(
      character,
      bastion,
      5,
    );
  });

  it("reports a failure without failing the attack", async () => {
    // Arrange
    const { character, bastion, env, services } = await setup();
    const failure = new Error("offline");
    services.visitorsAttacked.mockImplementation(() => Promise.reject(failure));

    // Act
    await eventDeps(env, settings).onAttack?.(character, bastion);

    // Assert
    expect(env.onError).toHaveBeenCalledWith(failure);
  });
});

describe("eventRoller", () => {
  it("rolls through the GM's services", async () => {
    // Arrange
    const { character, env, services } = await setup();

    // Act
    const kind = await eventRoller(env, settings)(character);

    // Assert
    expect(kind).toBe("treasure");
    expect(services.rollEvent).toHaveBeenCalledWith(
      character,
      expect.objectContaining({ port: env.port }),
    );
  });
});

describe("choiceCloser", () => {
  it("closes the character's choices in its queue", async () => {
    // Arrange
    const { character, env, services } = await setup();
    const queue = createSerializer();
    let release = (): void => undefined;
    const busy = queue(
      character.uuid,
      () => new Promise<void>((resolve) => (release = resolve)),
    );

    // Act
    const closing = choiceCloser(env, settings, queue)(character);
    await Promise.resolve();

    // Assert: it waits for the task ahead of it
    expect(services.closeChoices).not.toHaveBeenCalled();
    release();
    await busy;
    await closing;
    expect(services.closeChoices).toHaveBeenCalledWith(
      character,
      expect.objectContaining({ port: env.port }),
    );
    // Training and Theater choices lapse at the same turn end.
    expect(services.closeTrainings).toHaveBeenCalledWith(
      character,
      expect.objectContaining({ port: env.port }),
    );
    expect(services.closeTheater).toHaveBeenCalledWith(
      character,
      expect.objectContaining({ port: env.port }),
    );
  });
});

describe("eventAnswerAction", () => {
  it("checks who asks, then answers in the character's queue", async () => {
    // Arrange
    const { character, env, services } = await setup();
    const raw = { characterUuid: character.uuid, choiceId: "c1" };

    // Act
    const prepared = eventAnswerAction(env, settings)(raw, {
      id: "player1",
      isGM: false,
    });

    // Assert
    if (!("run" in prepared)) throw new Error("refused");
    expect(prepared.key).toBe(character.uuid);
    expect(await prepared.run()).toEqual({ ok: true, value: "sent" });
    expect(services.answerChoice).toHaveBeenCalled();
  });

  it("refuses a user who doesn't own the character", async () => {
    const { character, env } = await setup();

    expect(
      eventAnswerAction(env, settings)(
        { characterUuid: character.uuid },
        { id: "player2", isGM: false },
      ),
    ).toEqual(refused("forbidden"));
  });
});

describe("settleHooks", () => {
  it("refuses an owner away and out of touch for an event's entry only", async () => {
    // Arrange
    const { character, bastion, env } = await setup();
    await bastion.setFlag("immersive-bastions", "presence", {
      away: true,
      canCommunicate: false,
    });
    await bastion.setFlag("immersive-bastions", "eventChoices", {
      o: { id: "o", kind: "opportunity", turn: 1, ledgerId: "e1" },
    });
    await bastion.setFlag(
      "immersive-bastions",
      "ledger.e1",
      createEntry({
        id: "e1",
        facilityId: "",
        source: "event",
        amountGp: 500,
        status: "awaiting",
        createdAt: 0,
      }),
    );

    // Act
    const hooks = settleHooks(env, settings);

    // Assert
    expect(hooks.payRefusal?.(character, "e1")).toBe("away");
    expect(hooks.payRefusal?.(character, "other")).toBeUndefined();
  });

  it("hands a settled entry to the GM's services", async () => {
    // Arrange
    const { character, env, services } = await setup();

    // Act
    await settleHooks(env, settings).afterSettle?.(character, "e1");

    // Assert
    expect(services.eventSettled).toHaveBeenCalledWith(
      character,
      "e1",
      expect.objectContaining({ port: env.port }),
    );
  });
});
