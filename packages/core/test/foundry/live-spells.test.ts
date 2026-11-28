import { afterEach, describe, expect, it, vi } from "vitest";
import {
  liveWizardList,
  type SpellList,
} from "../../src/foundry/live-spells.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

const list: SpellList = { has: () => true, identifiers: new Set(["fireball"]) };

describe("liveWizardList", () => {
  it("waits for dnd5e's registry, then gives the Wizard list", async () => {
    // Arrange: the registry is still loading its lists
    let ready = (): void => undefined;
    const loading = new Promise<void>((resolve) => {
      ready = resolve;
    });
    const forType = vi.fn(() => list);
    vi.stubGlobal("dnd5e", {
      registry: { ready: loading, spellLists: { forType } },
    });

    // Act
    const asked = liveWizardList();
    await Promise.resolve();
    const early = forType.mock.calls.length;
    ready();

    // Assert
    await expect(asked).resolves.toBe(list);
    expect(early).toBe(0);
    expect(forType).toHaveBeenCalledWith("class", "wizard");
  });

  it("gives none without dnd5e's registry or a Wizard list", async () => {
    await expect(liveWizardList()).resolves.toBeUndefined();

    vi.stubGlobal("dnd5e", {
      registry: {
        ready: Promise.resolve(),
        spellLists: { forType: () => null },
      },
    });
    await expect(liveWizardList()).resolves.toBeUndefined();
  });
});
