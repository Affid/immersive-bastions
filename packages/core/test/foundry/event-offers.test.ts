import { describe, expect, it } from "vitest";
import { rollBastionEvent } from "../../src/foundry/bastion-events.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

/** Events apply at once here; held events are in event-held.test.ts. */
const SETTINGS = { ...DEFAULT_SETTINGS, confirmEvents: false };
const gmIds = () => ["gm1"];

const M = "immersive-bastions";

/** A world without the DMG table, in the GM's turn 4. */
async function setup(facilitySystem: object = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    defenders: { value: ["Actor.d1", "Actor.d2"], max: 12 },
    hirelings: { value: ["Actor.h1"], max: 1 },
    ...facilitySystem,
  });
  const bastion = await ensureStorage(world, character);
  const deps = {
    port: world.port,
    settings: () => ({ ...SETTINGS, eventTable: "" }),
    gmIds,
    turnOf: () => 4,
  };
  return { world, character, facility, bastion, deps };
}

type Flags = Record<string, Record<string, unknown>>;

const card = (world: ReturnType<typeof fakeWorld>) =>
  world.messages.at(-1) as { content: string; flags: Flags };

const choices = (bastion: { getFlag(s: string, k: string): unknown }) =>
  (bastion.getFlag(M, "eventChoices") ?? {}) as Record<
    string,
    Record<string, unknown>
  >;

describe("events that wait for the owner's choice", () => {
  it("offers an Extraordinary Opportunity as a 500 gp entry and a choice", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    world.rolls.push([60]);

    // Act
    const kind = await rollBastionEvent(character, deps);

    // Assert
    expect(kind).toBe("extraordinary-opportunity");
    const flags = card(world).flags[M] ?? {};
    const ledgerId = flags.ledgerId as string;
    const choiceId = flags.choiceId as string;
    expect(bastion.getFlag(M, `ledger.${ledgerId}`)).toMatchObject({
      source: "event",
      amountGp: 500,
      status: "awaiting",
      facilityId: "",
    });
    expect(choices(bastion)[choiceId]).toEqual({
      id: choiceId,
      kind: "opportunity",
      turn: 4,
      ledgerId,
    });
  });

  it("offers a Magical Discovery as a choice", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    world.rolls.push([81]);

    // Act
    await rollBastionEvent(character, deps);

    // Assert
    const choiceId = card(world).flags[M]?.choiceId as string;
    expect(choices(bastion)[choiceId]).toMatchObject({
      kind: "discovery",
      turn: 4,
    });
    expect(card(world).content).toContain(`${M}.events.discovery.offer`);
  });

  it("offers a Request for Aid when the bastion has defenders", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    world.rolls.push([95]);

    // Act
    await rollBastionEvent(character, deps);

    // Assert
    const choiceId = card(world).flags[M]?.choiceId as string;
    expect(choices(bastion)[choiceId]).toMatchObject({
      kind: "aid",
      defenders: 2,
    });
    expect(card(world).content).toContain(
      `${M}.events.aid.offer {&quot;count&quot;:&quot;2&quot;}`,
    );
  });

  it("counts guest mercenaries as defenders to send", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup({
      defenders: { value: [], max: 12 },
    });
    await bastion.setFlag(M, "guests", { mercenaries: 1, monster: false });
    world.rolls.push([95]);

    // Act
    await rollBastionEvent(character, deps);

    // Assert
    expect(card(world).flags[M]?.choiceId).toBeDefined();
  });

  it("only notes a Request for Aid when there is nobody to send", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup({
      defenders: { value: [], max: 12 },
    });
    world.rolls.push([95]);

    // Act
    await rollBastionEvent(character, deps);

    // Assert
    expect(card(world).flags[M]?.choiceId).toBeUndefined();
    expect(card(world).content).toContain(`${M}.events.aid.none`);
    expect(choices(bastion)).toEqual({});
  });

  it("records a criminal hireling's bribe as a choice on a room with hirelings", async () => {
    // Arrange: the first room has no hireling, the second has one
    const { world, character, facility, bastion, deps } = await setup({
      hirelings: { value: [], max: 1 },
    });
    const staffed = character.addItem({
      name: "Library",
      type: "facility",
      system: {
        type: { value: "special", subtype: "library" },
        progress: { value: 0, max: null, order: "", paid: false },
        hirelings: { value: ["Actor.h2"], max: 1 },
        disabled: false,
      },
    });
    world.rolls.push([57], [2]);

    // Act
    await rollBastionEvent(character, deps);

    // Assert
    const flags = card(world).flags[M] ?? {};
    const choiceId = flags.choiceId as string;
    expect(choices(bastion)[choiceId]).toEqual({
      id: choiceId,
      kind: "bribe",
      turn: 4,
      ledgerId: flags.ledgerId,
      facilityId: staffed.id,
    });
    expect(
      bastion.getFlag(M, `ledger.${String(flags.ledgerId)}`),
    ).toMatchObject({ source: "bribe", facilityId: staffed.id, amountGp: 200 });
    expect(facility.id).not.toBe(staffed.id);
  });

  it("finds no criminal when no room has a hireling", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup({
      hirelings: { value: [], max: 1 },
    });
    world.rolls.push([57]);

    // Act
    await rollBastionEvent(character, deps);

    // Assert
    expect(card(world).content).toContain(`${M}.events.criminal.none`);
    expect(choices(bastion)).toEqual({});
  });

  it("leaves a choice to the GM when twenty are open already", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    const open = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [
        `c${String(i)}`,
        { id: `c${String(i)}`, kind: "discovery", turn: 1 },
      ]),
    );
    await bastion.setFlag(M, "eventChoices", open);
    world.rolls.push([81]);

    // Act
    await rollBastionEvent(character, deps);

    // Assert
    expect(card(world).flags[M]?.choiceId).toBeUndefined();
    expect(card(world).content).toContain(`${M}.events.choices.full`);
  });
});

describe("Inner Peace", () => {
  it("rolls twice and offers both events, using the charge", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    await bastion.setFlag(M, "innerPeace", true);
    world.rolls.push([52], [100]);

    // Act
    const kind = await rollBastionEvent(character, deps);

    // Assert
    expect(kind).toBeUndefined();
    const flags = card(world).flags[M] ?? {};
    expect(flags).toMatchObject({ card: "event", actorUuid: character.uuid });
    expect(flags.event).toBeUndefined();
    expect(choices(bastion)[flags.choiceId as string]).toMatchObject({
      kind: "peace",
      events: ["attack", "treasure"],
    });
    expect(bastion.getFlag(M, "innerPeace")).toBeUndefined();
    expect(world.messages).toHaveLength(1);
  });

  it("applies at once when both rolls give the same event", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();
    await bastion.setFlag(M, "innerPeace", true);
    world.rolls.push([10], [20]);

    // Act
    const kind = await rollBastionEvent(character, deps);

    // Assert
    expect(kind).toBe("all-is-well");
    expect(choices(bastion)).toEqual({});
    expect(bastion.getFlag(M, "innerPeace")).toBeUndefined();
  });

  it("rolls once without the charge", async () => {
    // Arrange
    const { world, character, deps } = await setup();
    world.rolls.push([10], [52]);

    // Act
    const kind = await rollBastionEvent(character, deps);

    // Assert
    expect(kind).toBe("all-is-well");
    expect(world.rolls).toEqual([[52]]);
  });
});
