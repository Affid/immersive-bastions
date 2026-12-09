import { describe, expect, it, vi } from "vitest";
import { NOTHING_AHEAD } from "../../src/domain/recruit-ahead.ts";
import {
  constructQuestion,
  type ConstructQuestion,
} from "../../src/foundry/construct-pick.ts";
import {
  chooseRecruit,
  installRecruitPicker,
  type PickDeps,
} from "../../src/foundry/recruit-pick.ts";
import type { OutcomeAsk } from "../../src/foundry/research-ask.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  FakeActor,
  fakeWorld,
  type FakeWorld,
} from "../fakes.ts";

/** The Construct Forge's list, asked when Recruit is issued or queued. */

const M = "immersive-bastions";
const SRD = "Compendium.dnd5e.actors24.Actor";
const MM = "Compendium.dnd-monster-manual.actors.Actor";
const EFA = "Compendium.dnd-forge-artificer.actors.Actor";

type Listener = (...args: unknown[]) => unknown;

/** dnd5e's SRD constructs, as its pack has them. */
function srd(world: FakeWorld): void {
  const constructs: [string, string, string, number][] = [
    ["mmAnimatedArmor0", "Animated Armor", "med", 1],
    ["mmAnimatedFlying", "Animated Flying Sword", "sm", 0.25],
    ["mmAnimatedRugOfS", "Animated Rug of Smothering", "lg", 2],
    ["mmShieldGuardian", "Shield Guardian", "lg", 7],
  ];
  for (const [id, name, size, cr] of constructs)
    world.documents.set(
      `${SRD}.${id}`,
      new FakeActor({
        name,
        type: "npc",
        system: { traits: { size }, details: { cr } },
      }),
    );
}

function setup(answer: string | null, withAsk = true) {
  const world = fakeWorld();
  srd(world);
  const { facility } = characterWithFacility(world, "", {
    identifier: "construct-forge",
    defenders: { value: [], max: null },
  });
  const listeners: Listener[] = [];
  const activity = { id: "act1", type: "order", order: "recruit" };
  const passedThrough: unknown[] = [];
  const use = vi.fn(() => {
    passedThrough.push(
      listeners.map((fn) => fn({ ...activity, item: facility }))[0],
    );
    return Promise.resolve({});
  });
  facility.system.activities = { get: () => ({ ...activity, use }) };
  const askConstruct = vi.fn<OutcomeAsk["askConstruct"]>(() =>
    Promise.resolve(answer),
  );
  const ask = { askConstruct } as unknown as OutcomeAsk;
  const deps: PickDeps = {
    port: world.port,
    onError: vi.fn(),
    browseActor: vi.fn(() => Promise.resolve(null)),
    confirm: vi.fn(() => Promise.resolve(true)),
    ...(withAsk ? { outcomeAsk: () => Promise.resolve(ask) } : {}),
  };
  installRecruitPicker(
    {
      on: (_hook, fn) => {
        listeners.push(fn as Listener);
        return 1;
      },
    },
    deps,
  );
  const fire = () =>
    listeners
      .map((fn) => fn({ ...activity, item: facility }))
      .find((r) => r === false);
  const room = facility as unknown as FacilityItem;
  return {
    world,
    facility,
    room,
    deps,
    askConstruct,
    use,
    fire,
    passedThrough,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const row = (question: ConstructQuestion, id: string) =>
  question.options.find((o) => o.id === id);

describe("constructQuestion", () => {
  it("lists the eight constructs with their days and cost", () => {
    // Arrange
    const { world, room } = setup(null);

    // Act
    const question = constructQuestion(room, world.port);

    // Assert
    expect(question.room).toBe("Smithy");
    expect(question.options.map((o) => [o.id, o.days, o.gold])).toEqual([
      ["mmAnimatedArmor0", 14, 1000],
      ["mmAnimatedBroom0", 7, 250],
      ["mmAnimatedFlying", 7, 250],
      ["mmAnimatedRugOfS", 21, 2000],
      ["mmHelmedHorror00", 42, 5000],
      ["mmScarecrow00000", 14, 1000],
      ["mmShieldGuardian", 63, 25000],
      ["efaWarforgedTita", 250, 200000],
    ]);
    expect(row(question, "mmShieldGuardian")?.name).toBe(
      `${M}.constructs.name.shieldGuardian`,
    );
  });

  it("says which module a construct no pack has needs", () => {
    // Arrange: dnd5e's SRD only
    const { world, room } = setup(null);

    // Act
    const question = constructQuestion(room, world.port);

    // Assert
    expect(row(question, "mmAnimatedFlying")?.needs).toBeUndefined();
    expect(row(question, "mmHelmedHorror00")?.needs).toBe(
      `${M}.constructs.needs.mm`,
    );
    expect(row(question, "efaWarforgedTita")?.needs).toBe(
      `${M}.constructs.needs.efa`,
    );
  });

  it("offers what the Monster Manual and the book bring once there", () => {
    // Arrange
    const { world, room } = setup(null);
    world.documents.set(`${MM}.mmHelmedHorror00`, { name: "Helmed Horror" });
    world.documents.set(`${EFA}.efaWarforgedTita`, { name: "Warforged Titan" });

    // Act
    const question = constructQuestion(room, world.port);

    // Assert
    expect(question.options.filter((o) => o.needs).map((o) => o.id)).toEqual([
      "mmAnimatedBroom0",
      "mmScarecrow00000",
    ]);
  });
});

describe("the Construct Forge's recruit", () => {
  it("asks the list instead of dnd5e's dialog, then issues at the construct's days and cost", async () => {
    // Arrange
    const ctx = setup("mmShieldGuardian");

    // Act
    const result = ctx.fire();
    await flush();

    // Assert
    expect(result).toBe(false);
    expect(ctx.deps.browseActor).not.toHaveBeenCalled();
    expect(ctx.askConstruct).toHaveBeenCalledOnce();
    expect(ctx.facility.getFlag(M, "recruit")).toEqual({
      kind: "creature",
      sourceUuid: `${SRD}.mmShieldGuardian`,
      name: "Shield Guardian",
      size: "lg",
      cr: 7,
    });
    expect(ctx.use).toHaveBeenCalledWith(
      { costs: { days: 63, gold: 25000 } },
      { configure: false },
      {},
    );
    expect(ctx.passedThrough).toEqual([undefined]);
  });

  it("takes the construct from the first pack that has it", async () => {
    // Arrange: the Monster Manual has the armor too
    const ctx = setup("mmAnimatedArmor0");
    ctx.world.documents.set(`${MM}.mmAnimatedArmor0`, {
      name: "Animated Armor",
    });

    // Act
    ctx.fire();
    await flush();

    // Assert
    expect(ctx.facility.getFlag(M, "recruit")).toMatchObject({
      sourceUuid: `${SRD}.mmAnimatedArmor0`,
    });
  });

  it("issues nothing when the list is closed or names one no pack has", async () => {
    // Arrange
    const closed = setup(null);
    const missing = setup("mmHelmedHorror00");
    const unknown = setup("mmBrownBear00000");

    // Act
    for (const ctx of [closed, missing, unknown]) ctx.fire();
    await flush();

    // Assert
    for (const ctx of [closed, missing, unknown]) {
      expect(ctx.use).not.toHaveBeenCalled();
      expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
    }
  });

  it("says so when the construct can't be read from its pack", async () => {
    // Arrange: the index has it, the pack doesn't load it
    const ctx = setup("mmAnimatedFlying");
    ctx.world.documents.set(`${SRD}.mmAnimatedFlying`, { name: "Sword" });

    // Act
    ctx.fire();
    await flush();

    // Assert
    expect(ctx.use).not.toHaveBeenCalled();
    expect(ctx.world.notices.at(-1)?.message).toContain(
      `${M}.constructs.missing`,
    );
  });

  it("leaves dnd5e's own dialog when the list can't load", () => {
    // Arrange
    const ctx = setup("mmAnimatedFlying", false);

    // Act
    const result = ctx.fire();

    // Assert
    expect(result).toBeUndefined();
  });

  it("is chosen in the same list for the week plan, issuing nothing", async () => {
    // Arrange
    const ctx = setup("mmAnimatedFlying");

    // Act
    const choice = await chooseRecruit(ctx.room, ctx.deps, NOTHING_AHEAD);

    // Assert
    expect(choice).toEqual({
      kind: "creature",
      sourceUuid: `${SRD}.mmAnimatedFlying`,
      name: "Animated Flying Sword",
      size: "sm",
      cr: 0.25,
    });
    expect(ctx.use).not.toHaveBeenCalled();
  });

  it("can't be chosen for the week plan without the list", async () => {
    // Arrange
    const ctx = setup("mmAnimatedFlying", false);

    // Act
    const choice = await chooseRecruit(ctx.room, ctx.deps, NOTHING_AHEAD);

    // Assert
    expect(choice).toBeNull();
  });
});
