import { describe, expect, it, vi } from "vitest";
import {
  AMETHYST_DEN,
  ZHENTARIM_STATION,
} from "../../src/domain/faerun-rooms.ts";
import { bookOutcomeDone } from "../../src/foundry/book-outcome-done.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

interface Made {
  readonly name?: string;
  readonly origin?: string;
  readonly duration?: unknown;
  readonly flags?: Record<string, { benefit?: { slot?: string } }>;
}

/** A book room's character that keeps the effects made on it. */
async function setup(kind: string) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: kind,
  });
  const created: Made[] = [];
  const deleted: string[] = [];
  Object.assign(character, {
    effects: [
      {
        id: "old",
        getFlag: () => ({ slot: `room.${kind}`, bastionId: "b0" }),
      },
    ],
    createEmbeddedDocuments: vi.fn((_t: string, data: readonly object[]) => {
      created.push(...(data as Made[]));
      return Promise.resolve([]);
    }),
    deleteEmbeddedDocuments: vi.fn((_t: string, ids: readonly string[]) => {
      deleted.push(...ids);
      return Promise.resolve([]);
    }),
  });
  const bastion = await ensureStorage(world, character);
  const gm = memoryGmState();
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    gm,
    turnOf: () => 2,
    journals: { get: () => undefined, create: vi.fn() },
    drawImplement: () => Promise.resolve(undefined),
  };
  const real = facility as unknown as FacilityItem;
  return {
    world,
    character,
    facility: real,
    bastion,
    gm,
    deps,
    created,
    deleted,
  };
}

const lastCard = (world: ReturnType<typeof fakeWorld>): string =>
  JSON.stringify(world.messages.at(-1));

describe("the Amethyst Dragon Den's finished Empower", () => {
  it("gives the owner at the bastion psychic resistance for 7 days, with a card", async () => {
    // Arrange
    const ctx = await setup(AMETHYST_DEN);

    // Act
    await bookOutcomeDone(ctx.facility, "den", ctx.deps);

    // Assert
    expect(ctx.created).toHaveLength(1);
    expect(ctx.created[0]).toMatchObject({
      name: `${M}.benefits.name.room.amethyst-dragon-den`,
      origin: ctx.facility.uuid,
      duration: { value: 7, units: "days" },
      flags: { [M]: { benefit: { slot: "room.amethyst-dragon-den" } } },
    });
    expect(ctx.deleted).toEqual(["old"]);
    expect(lastCard(ctx.world)).toContain(`${M}.faerun.card.denDone`);
    expect(ctx.world.messages.at(-1)).toMatchObject({
      whisper: ["player1", "gm1"],
    });
  });

  it("gives nothing to an owner away from the bastion, and says the training didn't happen", async () => {
    // Arrange
    const ctx = await setup(AMETHYST_DEN);
    await ctx.bastion.setFlag(M, "presence", {
      away: true,
      canCommunicate: true,
    });

    // Act
    await bookOutcomeDone(ctx.facility, "den", ctx.deps);

    // Assert
    expect(ctx.created).toEqual([]);
    expect(lastCard(ctx.world)).toContain(`${M}.faerun.card.denMissed`);
  });

  it("gives nothing to an owner out of commission", async () => {
    // Arrange
    const ctx = await setup(AMETHYST_DEN);
    await ctx.gm.update(ctx.bastion.id, { outOfCommission: true });

    // Act
    await bookOutcomeDone(ctx.facility, "den", ctx.deps);

    // Assert
    expect(ctx.created).toEqual([]);
    expect(lastCard(ctx.world)).toContain(`${M}.faerun.card.denMissed`);
  });
});

describe("the Zhentarim Travel Station's finished Research", () => {
  it("gives the owner Reconnaissance with no fixed end, with a card saying to delete it", async () => {
    // Arrange
    const ctx = await setup(ZHENTARIM_STATION);
    await ctx.bastion.setFlag(M, "presence", {
      away: true,
      canCommunicate: true,
    });

    // Act
    await bookOutcomeDone(ctx.facility, "reconnaissance", ctx.deps);

    // Assert
    expect(ctx.created).toHaveLength(1);
    expect(ctx.created[0]).toMatchObject({
      name: `${M}.benefits.name.room.zhentarim-travel-station`,
      flags: { [M]: { benefit: { slot: "room.zhentarim-travel-station" } } },
    });
    expect(ctx.created[0]).not.toHaveProperty("duration");
    expect(lastCard(ctx.world)).toContain(`${M}.faerun.card.recon`);
  });
});

describe("a book room's outcome without its character or bastion", () => {
  it("does nothing for a room no character holds", async () => {
    // Arrange
    const ctx = await setup(AMETHYST_DEN);
    const loose = { ...ctx.facility, parent: null } as unknown as FacilityItem;

    // Act
    await bookOutcomeDone(loose, "den", ctx.deps);

    // Assert
    expect(ctx.created).toEqual([]);
    expect(ctx.world.messages).toEqual([]);
  });
});
