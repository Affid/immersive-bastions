import { describe, expect, it, vi } from "vitest";
import { TOURNAMENT_FIELD } from "../../src/domain/faerun-rooms.ts";
import { outcomeOf } from "../../src/domain/outcomes.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { outcomeDone } from "../../src/foundry/outcome-done.ts";
import {
  liveRenownOn,
  RENOWN_FACTION,
  tournamentDone,
} from "../../src/foundry/tournament-done.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

async function setup(renown: boolean) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: TOURNAMENT_FIELD,
  });
  facility.name = "The Lists";
  await ensureStorage(world, character);
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    renownOn: () => renown,
  };
  return {
    world,
    character,
    facility: facility as unknown as FacilityItem,
    deps,
  };
}

const lastCard = (world: ReturnType<typeof fakeWorld>): string =>
  JSON.stringify(world.messages.at(-1));

describe("the Tournament Field's finished Empower", () => {
  it("gives the owner a renown item for the Order of the Gauntlet when dnd5e's Renown is on", async () => {
    // Arrange
    const ctx = await setup(true);

    // Act
    await tournamentDone(ctx.facility, ctx.deps);

    // Assert
    const renown = ctx.character.items.all.filter((i) => i.type === "renown");
    expect(renown).toHaveLength(1);
    expect(renown[0]?.name).toBe(`${M}.faerun.renown.name`);
    expect(renown[0]?.system).toEqual({
      modifiers: [{ faction: "order-of-the-gauntlet", value: 1 }],
    });
    expect(renown[0]?.flags).toEqual({
      [M]: { renown: ctx.facility.uuid },
    });
    expect(lastCard(ctx.world)).toContain(`${M}.faerun.card.tournament`);
    expect(ctx.world.messages.at(-1)).toMatchObject({
      whisper: ["player1", "gm1"],
    });
  });

  it("uses dnd5e's renown icon and the identifier dnd5e makes of the order's name", async () => {
    // Arrange
    const ctx = await setup(true);
    const create = vi.spyOn(ctx.character, "createEmbeddedDocuments");

    // Act
    await tournamentDone(ctx.facility, ctx.deps);

    // Assert
    expect(RENOWN_FACTION).toBe("order-of-the-gauntlet");
    expect(create.mock.calls[0]?.[1]).toEqual([
      expect.objectContaining({
        type: "renown",
        img: "systems/dnd5e/icons/svg/items/renown.svg",
      }),
    ]);
  });

  it("only posts the card, saying to note it, when Renown is off", async () => {
    // Arrange
    const ctx = await setup(false);

    // Act
    await tournamentDone(ctx.facility, ctx.deps);

    // Assert
    expect(ctx.character.items.all.some((i) => i.type === "renown")).toBe(
      false,
    );
    expect(lastCard(ctx.world)).toContain(`${M}.faerun.card.tournamentNote`);
    expect(lastCard(ctx.world)).toContain("&quot;room&quot;:&quot;The Lists");
  });

  it("does nothing for a facility without a character", async () => {
    // Arrange
    const ctx = await setup(true);
    const loose = { ...ctx.facility, parent: null } as unknown as FacilityItem;

    // Act
    await tournamentDone(loose, ctx.deps);

    // Assert
    expect(ctx.world.messages).toHaveLength(0);
  });
});

describe("liveRenownOn", () => {
  it("reads dnd5e's Renown setting, and is off when it can't be read", () => {
    // Arrange
    const get = vi.fn((scope: string, key: string) =>
      scope === "dnd5e" && key === "renownScore" ? true : undefined,
    );
    vi.stubGlobal("game", { settings: { get } });

    // Act and assert
    expect(liveRenownOn()).toBe(true);
    get.mockImplementation(() => {
      throw new Error("Not registered");
    });
    expect(liveRenownOn()).toBe(false);
    vi.unstubAllGlobals();
    expect(liveRenownOn()).toBe(false);
  });
});

describe("the Tournament Field's outcome", () => {
  it("is the Empower's alone", () => {
    expect(outcomeOf(TOURNAMENT_FIELD, "empower")).toBe("tournament");
    expect(outcomeOf(TOURNAMENT_FIELD, "recruit")).toBeUndefined();
    expect(outcomeOf("smithy", "empower")).toBeUndefined();
  });

  it("is done by the GM's outcomes, with the card alone when Renown can't be read", async () => {
    // Arrange
    const ctx = await setup(true);
    const deps = {
      port: ctx.world.port,
      recipients: () => ["gm1"],
      journals: { get: () => undefined, create: vi.fn() },
      turnOf: () => 1,
      drawImplement: () => Promise.resolve(undefined),
      gm: memoryGmState(),
    };

    // Act
    await outcomeDone(ctx.facility, "tournament", deps);

    // Assert
    expect(lastCard(ctx.world)).toContain(`${M}.faerun.card.tournamentNote`);
  });
});
