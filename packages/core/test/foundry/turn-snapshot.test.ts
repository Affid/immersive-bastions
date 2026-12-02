import { describe, expect, it } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { readSnapshot, textHash } from "../../src/foundry/turn-snapshot.ts";
import type { ChatMessageDocument } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const card = (id: string, actor: string, isGM: boolean, claimed: boolean) =>
  ({
    id,
    type: "bastionTurn",
    speaker: { actor },
    author: { isGM },
    system: { items: [{ uuid: "x", claimed }], gold: { value: 0 } },
  }) as unknown as ChatMessageDocument;

describe("readSnapshot", () => {
  it("counts only GMs' turn cards and keeps page text as a hash", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag("immersive-bastions", "loreJournal", "j1");
    const pages = [
      {
        id: "p1",
        name: "Dragons",
        text: { content: "Where?" },
        ownership: { default: 0 },
      },
    ];

    // Act
    const snapshot = readSnapshot(character, bastion, {
      port: world.port,
      gm: memoryGmState(),
      messages: () => [
        card("c1", character.id, true, false),
        card("c2", character.id, false, false),
        card("c3", "someone", true, false),
      ],
      journals: { get: (id) => (id === "j1" ? { id, pages } : undefined) },
    });

    // Assert
    expect(snapshot.cards).toEqual({ c1: { left: true } });
    expect(snapshot.pages).toEqual({
      "j1.p1": { name: "Dragons", text: textHash("Where?"), shown: false },
    });
    expect(textHash("Where?")).not.toBe(textHash("Where!"));
  });
});
