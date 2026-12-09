import { describe, expect, it, vi } from "vitest";
import { DRAGONMARK_OUTPOST } from "../../src/domain/khorvaire-rooms.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  modeCard,
  saveMode,
  type ModeDeps,
} from "../../src/foundry/room-modes.ts";
import { modeHtml } from "../../src/foundry/room-modes-view.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

async function setup(
  options: { gm?: boolean; mark?: string; confirm?: boolean } = {},
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: DRAGONMARK_OUTPOST,
    size: "roomy",
  });
  facility.name = "Outpost";
  if (options.mark)
    character.addItem({
      name: "Mark",
      type: "feat",
      system: {
        identifier: options.mark,
        type: { value: "feat", subtype: "dragonmark" },
      },
    });
  const bastion = await ensureStorage(world, character);
  const deps: ModeDeps = {
    port: world.port,
    isGM: () => options.gm ?? false,
    canManage: () => true,
    gm: memoryGmState(),
    confirm: vi.fn(() => Promise.resolve(options.confirm ?? true)),
    onError: vi.fn(),
  };
  const real = facility as unknown as FacilityItem;
  return { world, character, facility, real, bastion, deps };
}

/** A panel whose one select for the room shows this house. */
const panel = (value: string) =>
  ({
    querySelectorAll: () => [{ value, dataset: { ibModeSlot: "0" } }],
  }) as unknown as ParentNode;

const app = () => ({ render: vi.fn() });

describe("the Dragonmark Outpost's house", () => {
  it("offers the thirteen houses to the owner, starting on the house of their mark", async () => {
    // Arrange
    const ctx = await setup({ mark: "mark-making" });

    // Act
    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

    // Assert
    expect(card).toMatchObject({
      kind: "house",
      chosen: [],
      slots: 1,
      canChange: true,
      suggested: "cannith",
    });
    expect(card?.options).toHaveLength(13);
  });

  it("suggests none for a mark two houses share", async () => {
    // Arrange
    const ctx = await setup({ mark: "mark-shadow" });

    // Act
    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

    // Assert
    expect(card?.suggested).toBeUndefined();
  });

  it("stays for the owner once picked; a GM may change it", async () => {
    // Arrange
    const owner = await setup();
    const gm = await setup({ gm: true });
    for (const ctx of [owner, gm])
      await ctx.facility.setFlag(M, "house", "orien");

    // Act
    const ownerCard = modeCard(
      owner.real,
      owner.character,
      owner.bastion,
      owner.deps,
    );
    const gmCard = modeCard(gm.real, gm.character, gm.bastion, gm.deps);

    // Assert
    expect(ownerCard).toMatchObject({ chosen: ["orien"], canChange: false });
    expect(ownerCard?.suggested).toBeUndefined();
    expect(gmCard).toMatchObject({ chosen: ["orien"], canChange: true });
  });

  it("is saved by the owner after a confirmation", async () => {
    // Arrange
    const ctx = await setup();
    const window = app();

    // Act
    await saveMode(panel("sivis"), ctx.character, ctx.facility.id, window, {
      ...ctx.deps,
    });

    // Assert
    expect(ctx.deps.confirm).toHaveBeenCalledWith(
      `${M}.bastion.rooms.mode.houseTitle`,
      `${M}.bastion.rooms.mode.houseConfirm ${JSON.stringify({
        house: `${M}.dragonmark.house.sivis`,
      })}`,
    );
    expect(ctx.facility.getFlag(M, "house")).toBe("sivis");
    expect(window.render).toHaveBeenCalled();
  });

  it("isn't saved when the owner declines, picks none, or picked before", async () => {
    // Arrange
    const declined = await setup({ confirm: false });
    const empty = await setup();
    const picked = await setup();
    await picked.facility.setFlag(M, "house", "orien");

    // Act
    for (const ctx of [declined, picked])
      await saveMode(
        panel("sivis"),
        ctx.character,
        ctx.facility.id,
        app(),
        ctx.deps,
      );
    await saveMode(panel(""), empty.character, empty.facility.id, app(), {
      ...empty.deps,
    });

    // Assert
    expect(declined.facility.getFlag(M, "house")).toBeUndefined();
    expect(empty.facility.getFlag(M, "house")).toBeUndefined();
    expect(picked.facility.getFlag(M, "house")).toBe("orien");
    expect(picked.deps.confirm).not.toHaveBeenCalled();
  });

  it("is changed by a GM at once", async () => {
    // Arrange
    const ctx = await setup({ gm: true });
    await ctx.facility.setFlag(M, "house", "orien");

    // Act
    await saveMode(
      panel("vadalis"),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );

    // Assert
    expect(ctx.facility.getFlag(M, "house")).toBe("vadalis");
    expect(ctx.deps.confirm).not.toHaveBeenCalled();
  });

  it("draws the suggested house selected and names the houses", async () => {
    // Arrange
    const ctx = await setup({ mark: "mark-storm" });
    const modes = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

    // Act
    const html = modeHtml(
      { id: "f1", name: "Outpost", ...(modes ? { modes } : {}) },
      l,
    );

    // Assert
    expect(html).toContain(`${M}.bastion.rooms.mode.houseNone`);
    expect(html).toContain(
      `<option value="lyrandar" selected>${M}.dragonmark.house.lyrandar</option>`,
    );
  });

  it("draws the house picked, with its hint", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.setFlag(M, "house", "orien");
    const modes = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

    // Act
    const html = modeHtml(
      { id: "f1", name: "Outpost", ...(modes ? { modes } : {}) },
      l,
    );

    // Assert
    expect(html).toContain(
      `${M}.bastion.rooms.mode.house{&quot;names&quot;:&quot;${M}.dragonmark.house.orien&quot;}`,
    );
    expect(html).toContain(`${M}.bastion.rooms.mode.houseHint`);
    expect(html).not.toContain("<select");
  });
});
