import { describe, expect, it } from "vitest";
import { installForgeCharge } from "../../src/foundry/forge-charge.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeActor,
} from "../fakes.ts";

const M = "immersive-bastions";

interface RestResult {
  type: string;
  updateItems: { _id: string; system: { uses: { spent: number } } }[];
}

async function setup(forge: Record<string, unknown> = {}) {
  // Arrange: the Artificer's Forge carries the Workshop's subtype and the book's identifier
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "workshop", {
    identifier: "artificers-forge",
    ...forge,
  });
  const wand = character.addItem({
    name: "Wand of Magic Missiles",
    type: "consumable",
    system: { rarity: "uncommon", properties: [], uses: { spent: 5, max: 7 } },
  });
  const rope = character.addItem({
    name: "Rope",
    type: "loot",
    system: { rarity: "", properties: [], uses: { spent: 2, max: 3 } },
  });
  const bastion = await ensureStorage(world, character);
  const gmState = memoryGmState();
  let owner = true;
  let pre: ((...args: unknown[]) => unknown) | undefined;
  const charged = installForgeCharge({
    hooks: {
      on: (name, fn) => {
        if (name === "dnd5e.preRestCompleted") pre = fn as typeof pre;
        return 1;
      },
    },
    port: world.port,
    gmState,
    isOwner: () => owner,
  });
  const rest = (
    config: unknown = { [M]: { atBastion: true } },
    who: FakeActor | null = character,
  ) => {
    const result: RestResult = {
      type: "long",
      updateItems: [
        { _id: wand.id, system: { uses: { spent: 3 } } },
        { _id: rope.id, system: { uses: { spent: 1 } } },
      ],
    };
    const answer = pre?.(who, result, config);
    return { result, answer, spent: result.updateItems[0]?.system.uses.spent };
  };
  const notOwner = () => {
    owner = false;
  };
  return {
    world,
    character,
    facility,
    wand,
    bastion,
    gmState,
    charged,
    rest,
    notOwner,
  };
}

describe("installForgeCharge, the Artificer's Forge", () => {
  it("gives the owner's magic items one more charge in a rest at the bastion", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const { result, answer, spent } = ctx.rest();

    // Assert
    expect(answer).toBeUndefined();
    expect(spent).toBe(2);
    expect(result.updateItems[1]?.system.uses.spent).toBe(1);
    expect(ctx.charged(result)).toEqual([ctx.wand.id]);
  });

  it("counts a rest with no dialog as at the bastion when the owner is there", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const { spent } = ctx.rest(undefined);

    // Assert
    expect(spent).toBe(2);
  });

  it("gives nothing away from the bastion", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const unticked = ctx.rest({ [M]: { atBastion: false } });
    await ctx.bastion.setFlag(M, "presence", { away: true });
    const away = ctx.rest();
    await ctx.bastion.setFlag(M, "presence", { away: false });
    await ctx.gmState.update(ctx.bastion.id, { outOfCommission: true });
    const down = ctx.rest();

    // Assert
    expect([unticked.spent, away.spent, down.spent]).toEqual([3, 3, 3]);
    expect(ctx.charged(unticked.result)).toEqual([]);
  });

  it("gives nothing with a Forge not built or shut, or a plain Workshop", async () => {
    // Arrange
    const unbuilt = await setup({ building: { built: false } });
    const shut = await setup({ disabled: true });
    const workshop = await setup({ identifier: "" });

    // Act
    const spent = [unbuilt, shut, workshop].map((ctx) => ctx.rest().spent);

    // Assert
    expect(spent).toEqual([3, 3, 3]);
  });

  it("gives nothing to a character the user doesn't own, an NPC or no actor", async () => {
    // Arrange
    const ctx = await setup();
    const npc = new FakeActor({ type: "npc" });

    // Act
    const other = ctx.rest(undefined, npc);
    const nobody = ctx.rest(undefined, null);
    ctx.notOwner();
    const stranger = ctx.rest();

    // Assert
    expect([other.spent, nobody.spent, stranger.spent]).toEqual([3, 3, 3]);
  });

  it("reads nothing for another rest, or for no rest", async () => {
    // Arrange
    const ctx = await setup();

    // Act and assert
    expect(ctx.charged({ updateItems: [] })).toEqual([]);
    expect(ctx.charged(null)).toEqual([]);
  });
});
