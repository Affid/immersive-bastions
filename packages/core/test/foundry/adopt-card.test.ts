import { describe, expect, it, vi } from "vitest";
import { addAdoptButton, adoptCardData } from "../../src/foundry/adopt-card.ts";
import { setHold } from "../../src/foundry/room-store.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

describe("adoptCardData", () => {
  it("names each character met, without enricher characters, and counts held rooms", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world);
    await character.update({ name: "Hero @UUID[x]{y} <b>" });
    const bastion = await ensureStorage(world, character);
    await setHold(bastion, facility.id, {
      reason: "unrecorded",
      costGp: 7,
      at: 1,
    });

    // Act
    const data = adoptCardData([character], world.port, ["gm1"]) as {
      whisper: string[];
      content: string;
    };

    // Assert
    expect(data.whisper).toEqual(["gm1"]);
    expect(data.content).toContain("&lt;b&gt;");
    expect(data.content).not.toContain("@UUID");
    expect(data.content).toContain('"held":"1"');
  });

  it("makes no card when no character has a bastion", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    expect(adoptCardData([character], world.port, ["gm1"])).toBeUndefined();
  });
});

describe("addAdoptButton", () => {
  it("draws the button, which opens the wizard", () => {
    // Arrange: just enough of a card's HTML
    let markup = "";
    let click: (() => void) | undefined;
    const container = {
      insertAdjacentHTML: (_where: string, html: string) => {
        markup += html;
      },
      querySelector: () => ({
        addEventListener: (_type: string, fn: () => void) => {
          click = fn;
        },
      }),
    } as unknown as Element;
    const open = vi.fn();

    // Act
    addAdoptButton(container, open, fakeWorld().port);
    click?.();

    // Assert
    expect(markup).toContain('data-ib-action="adopt"');
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("does nothing without a container", () => {
    expect(() => {
      addAdoptButton(null, vi.fn(), fakeWorld().port);
    }).not.toThrow();
  });
});
