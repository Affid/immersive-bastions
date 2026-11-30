import { describe, expect, it } from "vitest";
import { createEntry, transition } from "../../src/domain/ledger.ts";
import { closeDueChoices } from "../../src/foundry/event-close.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
} from "../fakes.ts";

/** Events apply at once here; held events are in event-held.test.ts. */
const SETTINGS = { ...DEFAULT_SETTINGS, confirmEvents: false };
const gmIds = () => ["gm1"];

const M = "immersive-bastions";

/** The GM's turn 5 is ending; choices of turn 4 are due. */
async function setup(hirelings: readonly string[] = ["Actor.h1"]) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    hirelings: { value: hirelings, max: 4 },
  });
  const bastion = await ensureStorage(world, character);
  const deps = {
    port: world.port,
    settings: () => ({ ...SETTINGS, eventTable: "" }),
    gmIds,
    turnOf: () => 5,
  };
  return { world, character, facility, bastion, deps };
}

const entry = (id: string, source: "event" | "bribe", facilityId = "") =>
  createEntry({
    id,
    facilityId,
    source,
    amountGp: source === "event" ? 500 : 200,
    status: "awaiting",
    createdAt: 0,
  });

async function open(bastion: FakeActor, choices: object, ledger: object = {}) {
  await bastion.setFlag(M, "eventChoices", choices);
  await bastion.setFlag(M, "ledger", ledger);
}

const choicesOf = (bastion: FakeActor) =>
  (bastion.getFlag(M, "eventChoices") ?? {}) as Record<string, unknown>;

const lastCard = (world: ReturnType<typeof fakeWorld>) =>
  world.messages.at(-1) as {
    content: string;
    flags: Record<string, Record<string, unknown>>;
  };

describe("closeDueChoices", () => {
  it("declines an opportunity left unanswered through the next turn", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    await open(
      bastion,
      { o: { id: "o", kind: "opportunity", turn: 4, ledgerId: "e1" } },
      { e1: entry("e1", "event") },
    );

    // Act
    await closeDueChoices(character, deps);

    // Assert
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({
      status: "declined",
      resolvedAt: 1000,
    });
    expect(choicesOf(bastion)).toEqual({});
    expect(lastCard(world).flags[M]).toMatchObject({
      card: "lapse",
      actorUuid: character.uuid,
    });
    expect(lastCard(world).content).toContain(`${M}.events.lapse.opportunity`);
  });

  it("keeps the choices made in the turn that is ending", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    await open(bastion, { a: { id: "a", kind: "aid", turn: 5 } });

    // Act
    await closeDueChoices(character, deps);

    // Assert
    expect(Object.keys(choicesOf(bastion))).toEqual(["a"]);
    expect(world.messages).toEqual([]);
  });

  it("never closes a Magical Discovery", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    await open(bastion, { d: { id: "d", kind: "discovery", turn: 1 } });

    // Act
    await closeDueChoices(character, deps);

    // Assert
    expect(Object.keys(choicesOf(bastion))).toEqual(["d"]);
    expect(world.messages).toEqual([]);
  });

  it("sends nobody for a Request for Aid left unanswered", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    await open(bastion, { a: { id: "a", kind: "aid", turn: 3 } });

    // Act
    await closeDueChoices(character, deps);

    // Assert
    expect(choicesOf(bastion)).toEqual({});
    expect(lastCard(world).content).toContain(`${M}.events.lapse.aid`);
  });

  it("applies Inner Peace's first roll when nobody picked", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    await open(bastion, {
      p: {
        id: "p",
        kind: "peace",
        turn: 4,
        events: ["friendly-visitors", "attack"],
      },
    });
    world.rolls.push([3]);

    // Act
    await closeDueChoices(character, deps);

    // Assert
    expect(choicesOf(bastion)).toEqual({});
    expect(bastion.system.currency).toMatchObject({ gp: 300 });
    expect(lastCard(world).flags[M]).toMatchObject({
      card: "event",
      event: "friendly-visitors",
    });
    expect(JSON.stringify(world.messages)).toContain(`${M}.events.lapse.peace`);
  });

  it("arrests a bribed hireling and shuts a room left with none", async () => {
    // Arrange
    const { world, character, facility, bastion, deps } = await setup();
    await open(
      bastion,
      {
        b: {
          id: "b",
          kind: "bribe",
          turn: 4,
          ledgerId: "e2",
          facilityId: facility.id,
        },
      },
      { e2: entry("e2", "bribe", facility.id) },
    );

    // Act
    await closeDueChoices(character, deps);

    // Assert
    expect(bastion.getFlag(M, "ledger.e2")).toMatchObject({
      status: "declined",
    });
    expect(facility.system.disabled).toBe(true);
    expect(lastCard(world).content).toContain(`${M}.events.lapse.bribeShut`);
  });

  it("keeps a room open when it has other hirelings", async () => {
    // Arrange
    const { world, character, facility, bastion, deps } = await setup([
      "Actor.h1",
      "Actor.h2",
    ]);
    await open(
      bastion,
      {
        b: {
          id: "b",
          kind: "bribe",
          turn: 4,
          ledgerId: "e2",
          facilityId: facility.id,
        },
      },
      { e2: entry("e2", "bribe", facility.id) },
    );

    // Act
    await closeDueChoices(character, deps);

    // Assert
    expect(facility.system.disabled).toBe(false);
    expect(lastCard(world).content).toContain(`${M}.events.lapse.bribe `);
  });

  it("only removes a choice whose entry was settled already", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    const paid = transition(entry("e1", "event"), "paid", 10, character.uuid);
    await open(
      bastion,
      { o: { id: "o", kind: "opportunity", turn: 4, ledgerId: "e1" } },
      { e1: paid },
    );

    // Act
    await closeDueChoices(character, deps);

    // Assert
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({ status: "paid" });
    expect(choicesOf(bastion)).toEqual({});
    expect(world.messages).toEqual([]);
  });

  it("does nothing without a bastion actor", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    // Act
    await closeDueChoices(character, {
      port: world.port,
      settings: () => SETTINGS,
      gmIds,
      turnOf: () => 5,
    });

    // Assert
    expect(world.messages).toEqual([]);
  });
});
