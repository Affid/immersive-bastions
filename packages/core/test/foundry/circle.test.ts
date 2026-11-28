import { describe, expect, it } from "vitest";
import {
  circleDone,
  endVisits,
  passVisits,
  plainName,
  type CircleDeps,
} from "../../src/foundry/circle.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const T = `${M}.circle`;
const CIRCLE = "circleRoom000001";
const OTHER = "circleRoom000002";

interface Card {
  readonly speaker: { readonly actor: string; readonly alias: string };
  readonly whisper: readonly string[];
  readonly content: string;
  readonly flags: Record<string, Record<string, unknown>>;
}

/** A character with a Teleportation Circle named "Circle <b>". */
function setup(level = 9) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  character.system.details = { level };
  const circle = character.addItem({
    _id: CIRCLE,
    name: "Circle <b>",
    type: "facility",
    system: {
      type: { value: "special", subtype: "teleportationCircle" },
      progress: { value: 0, max: null, order: "", paid: false },
      craft: { item: null, quantity: 1 },
      disabled: false,
    },
  });
  const deps: CircleDeps = {
    port: world.port,
    recipients: () => ["gm1", "player1"],
  };
  return {
    world,
    character,
    circle: circle as unknown as FacilityItem,
    deps,
  };
}

const cards = (world: FakeWorld) => world.messages as Card[];
const visitsOf = (bastion: FakeActor) => bastion.getFlag(M, "visits");

describe("circleDone", () => {
  it("records a 14-day visit on an even roll and tells the owners and GMs", async () => {
    // Arrange
    const { world, character, circle, deps } = setup();
    const bastion = await ensureStorage(world, character);
    world.rolls.push([2]);

    // Act
    await circleDone(circle, deps);

    // Assert
    expect(visitsOf(bastion)).toEqual({ [CIRCLE]: { daysLeft: 14 } });
    const [card] = cards(world);
    expect(card?.whisper).toEqual(["gm1", "player1"]);
    expect(card?.speaker).toEqual({ actor: character.id, alias: "Circle <b>" });
    expect(card?.content).toContain(`${T}.came`);
    expect(card?.content).toContain("Circle &lt;b&gt;");
    expect(card?.content).toContain("&quot;roll&quot;:&quot;2&quot;");
    expect(card?.content).toContain("&quot;days&quot;:&quot;14&quot;");
    expect(card?.content).toContain(`${T}.offer`);
    expect(card?.content).toContain("&quot;level&quot;:&quot;4&quot;");
    expect(card?.content).toContain("&quot;owner&quot;:&quot;Hero&quot;");
    expect(card?.content).not.toContain("<b>");
    expect(card?.flags[M]).toEqual({
      card: "circle",
      actorUuid: character.uuid,
    });
  });

  it("offers spells up to level 8 to an owner of level 17 or higher", async () => {
    const { world, character, circle, deps } = setup(17);
    await ensureStorage(world, character);
    world.rolls.push([2]);

    await circleDone(circle, deps);

    expect(cards(world)[0]?.content).toContain(
      "&quot;level&quot;:&quot;8&quot;",
    );
  });

  it("replaces a running visit with a new one", async () => {
    const { world, character, circle, deps } = setup();
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag(M, "visits", {
      [CIRCLE]: { daysLeft: 3 },
      [OTHER]: { daysLeft: 5 },
    });
    world.rolls.push([2]);

    await circleDone(circle, deps);

    expect(visitsOf(bastion)).toEqual({
      [CIRCLE]: { daysLeft: 14 },
      [OTHER]: { daysLeft: 5 },
    });
  });

  it("records nothing on an odd roll and says nobody answered", async () => {
    // Arrange
    const { world, character, circle, deps } = setup();
    const bastion = await ensureStorage(world, character);
    world.rolls.push([1]);

    // Act
    await circleDone(circle, deps);

    // Assert
    expect(visitsOf(bastion)).toBeUndefined();
    const [card] = cards(world);
    expect(cards(world)).toHaveLength(1);
    expect(card?.whisper).toEqual(["gm1", "player1"]);
    expect(card?.content).toContain(`${T}.none`);
    expect(card?.content).toContain("&quot;roll&quot;:&quot;1&quot;");
    expect(card?.content).not.toContain(`${T}.came`);
  });

  it("still posts its card when the character has no bastion actor", async () => {
    const { world, circle, deps } = setup();
    world.rolls.push([2]);

    await circleDone(circle, deps);

    expect(world.actors.some((a) => a.type === "group")).toBe(false);
    expect(cards(world)[0]?.content).toContain(`${T}.came`);
  });

  it("does nothing for a room without a character", async () => {
    const { world, circle, deps } = setup();
    (circle as unknown as { parent: null }).parent = null;

    await circleDone(circle, deps);

    expect(world.messages).toEqual([]);
  });
});

describe("passVisits", () => {
  it("takes the days off each visit in one update", async () => {
    // Arrange
    const { world, character, deps } = setup();
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag(M, "visits", {
      [CIRCLE]: { daysLeft: 14 },
      [OTHER]: { daysLeft: 10 },
    });
    const before = bastion.updates.length;

    // Act
    await passVisits(character, bastion, 7, deps);

    // Assert
    expect(visitsOf(bastion)).toEqual({
      [CIRCLE]: { daysLeft: 7 },
      [OTHER]: { daysLeft: 3 },
    });
    expect(bastion.updates.length - before).toBe(1);
    expect(world.messages).toEqual([]);
  });

  it("ends the visits that run out, with a card for each", async () => {
    // Arrange: the other room is gone, so its card has nothing to name
    const { world, character, deps } = setup();
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag(M, "visits", {
      [CIRCLE]: { daysLeft: 7 },
      [OTHER]: { daysLeft: 3 },
    });

    // Act
    await passVisits(character, bastion, 7, deps);

    // Assert
    expect(visitsOf(bastion)).toEqual({});
    const [card] = cards(world);
    expect(cards(world)).toHaveLength(1);
    expect(card?.whisper).toEqual(["gm1", "player1"]);
    expect(card?.content).toContain(`${T}.left`);
    expect(card?.content).toContain("Circle &lt;b&gt;");
  });

  it("keeps the remaining visits when one ends", async () => {
    const { world, character, deps } = setup();
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag(M, "visits", {
      [CIRCLE]: { daysLeft: 1 },
      [OTHER]: { daysLeft: 14 },
    });

    await passVisits(character, bastion, 1, deps);

    expect(visitsOf(bastion)).toEqual({ [OTHER]: { daysLeft: 13 } });
    expect(cards(world)).toHaveLength(1);
  });

  it("changes nothing when no whole day passes", async () => {
    const { world, character, deps } = setup();
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag(M, "visits", { [CIRCLE]: { daysLeft: 7 } });
    const before = bastion.updates.length;

    await passVisits(character, bastion, 0, deps);
    await passVisits(character, bastion, Number.NaN, deps);

    expect(bastion.updates.length).toBe(before);
    expect(visitsOf(bastion)).toEqual({ [CIRCLE]: { daysLeft: 7 } });
  });
});

describe("endVisits", () => {
  it("ends every visit at once, with a card for each room", async () => {
    // Arrange
    const { world, character, deps } = setup();
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag(M, "visits", {
      [CIRCLE]: { daysLeft: 14 },
      [OTHER]: { daysLeft: 3 },
    });

    // Act
    await endVisits(character, bastion, deps);

    // Assert
    expect(visitsOf(bastion)).toBeUndefined();
    const [card] = cards(world);
    expect(cards(world)).toHaveLength(1);
    expect(card?.whisper).toEqual(["gm1", "player1"]);
    expect(card?.content).toContain(`${T}.attacked`);
    expect(card?.content).toContain("Circle &lt;b&gt;");
  });

  it("does nothing without visits", async () => {
    const { world, character, deps } = setup();
    const bastion = await ensureStorage(world, character);
    const before = bastion.updates.length;

    await endVisits(character, bastion, deps);

    expect(bastion.updates.length).toBe(before);
    expect(world.messages).toEqual([]);
  });
});

describe("names in the circle's cards", () => {
  const TRICK = "Circle [[/r 1d20]] @Embed[Actor.x]{y}";
  const PLAIN = "Circle /r 1d20 EmbedActor.xy";

  it("strips the characters Foundry's enrichers read", () => {
    expect(plainName(TRICK)).toBe(PLAIN);
    expect(plainName("@UUID[Actor.a]{Boss}")).toBe("UUIDActor.aBoss");
    expect(plainName("Circle <b>")).toBe("Circle <b>");
  });

  it("puts no enricher syntax from the room's or the owner's name in a card", async () => {
    // Arrange
    const { world, character, circle, deps } = setup();
    character.name = "Hero @UUID[Actor.a]{Boss}";
    (circle as unknown as { name: string }).name = TRICK;
    const bastion = await ensureStorage(world, character);
    world.rolls.push([2]);

    // Act: the caster comes, then leaves
    await circleDone(circle, deps);
    await passVisits(character, bastion, 14, deps);

    // Assert
    const text = JSON.stringify(world.messages);
    expect(text).not.toMatch(/\[\[|@UUID|@Embed/);
    expect(text).toContain(PLAIN);
    expect(text).toContain("Hero UUIDActor.aBoss");
    expect(cards(world).map((card) => card.speaker.alias)).toEqual([
      PLAIN,
      PLAIN,
    ]);
  });
});

describe("days passing and an attack at once", () => {
  /**
   * As Foundry does: a write changes the bastion only once the server
   * answers, and the server applies writes in the order they were sent.
   * Returns the server's answer, held until called.
   */
  function slowServer(bastion: FakeActor): () => void {
    let answer = (): void => undefined;
    let line: Promise<unknown> = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const send =
      <A extends unknown[], R>(write: (...args: A) => Promise<R>) =>
      (...args: A): Promise<R> => {
        const sent = line.then(() => write(...args));
        line = sent;
        return sent;
      };
    bastion.update = send(bastion.update.bind(bastion));
    bastion.unsetFlag = send(bastion.unsetFlag.bind(bastion));
    return answer;
  }

  it("never brings back a visit an attack is ending", async () => {
    // Arrange
    const { world, character, deps } = setup();
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag(M, "visits", { [CIRCLE]: { daysLeft: 14 } });
    const answer = slowServer(bastion);

    // Act: the attack's removal is still on its way when days pass
    const attack = endVisits(character, bastion, deps);
    const days = passVisits(character, bastion, 7, deps);
    answer();
    await Promise.all([attack, days]);

    // Assert
    expect(visitsOf(bastion)).toBeUndefined();
    expect(cards(world)).toHaveLength(1);
  });

  it("still ends a visit when the attack comes while days pass", async () => {
    // Arrange
    const { world, character, deps } = setup();
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag(M, "visits", { [CIRCLE]: { daysLeft: 14 } });
    const answer = slowServer(bastion);

    // Act
    const days = passVisits(character, bastion, 7, deps);
    const attack = endVisits(character, bastion, deps);
    answer();
    await Promise.all([attack, days]);

    // Assert
    expect(visitsOf(bastion)).toBeUndefined();
    expect(JSON.stringify(world.messages)).toContain(`${T}.attacked`);
  });
});
