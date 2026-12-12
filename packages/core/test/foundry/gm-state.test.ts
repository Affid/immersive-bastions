import { describe, expect, it, vi } from "vitest";
import {
  GM_STATE_KEY,
  memoryGmState,
  NEW_GM_STATE,
  settingsGmState,
  type WritableSettings,
} from "../../src/foundry/gm-state.ts";

const M = "immersive-bastions";

/** World settings in memory, as Foundry stores an Object setting. */
function fakeSettings(initial: Record<string, unknown> = {}) {
  const values = new Map<string, unknown>([[`${M}.${GM_STATE_KEY}`, initial]]);
  const set = vi.fn((namespace: string, key: string, value: unknown) => {
    values.set(`${namespace}.${key}`, value);
    return Promise.resolve(value);
  });
  const store: WritableSettings = {
    register: vi.fn(),
    get: (namespace, key) => values.get(`${namespace}.${key}`),
    set,
  };
  const stored = () =>
    values.get(`${M}.${GM_STATE_KEY}`) as Record<string, unknown>;
  return { store, set, stored };
}

const kept = new Set(["bastionA", "bastionB"]);
const known = (id: string): boolean => kept.has(id);

describe("settingsGmState's prune", () => {
  it("drops the entries of actors that are gone and keeps the rest", async () => {
    // Arrange: two live bastions and two deleted ones
    const { store, stored } = fakeSettings({
      bastionA: { ...NEW_GM_STATE, turn: 3 },
      gone1: { ...NEW_GM_STATE, turn: 1 },
      bastionB: { ...NEW_GM_STATE, walled: true },
      gone2: { ...NEW_GM_STATE },
    });
    const gm = settingsGmState(store);

    // Act
    await gm.prune(known);

    // Assert
    expect(Object.keys(stored()).sort()).toEqual(["bastionA", "bastionB"]);
    expect(gm.get("bastionA").turn).toBe(3);
    expect(gm.get("bastionB").walled).toBe(true);
  });

  it("writes nothing when every entry's actor is still there", async () => {
    const { store, set } = fakeSettings({
      bastionA: { ...NEW_GM_STATE, turn: 2 },
    });

    await settingsGmState(store).prune(known);

    expect(set).not.toHaveBeenCalled();
  });

  it("keeps an update queued with it, in either order", async () => {
    // Arrange
    const { store, stored } = fakeSettings({ gone1: { ...NEW_GM_STATE } });
    const gm = settingsGmState(store);

    // Act: neither write may overwrite the other
    await Promise.all([
      gm.update("bastionA", { turn: 4 }),
      gm.prune(known),
      gm.update("bastionB", { abandoned: true }),
    ]);

    // Assert
    expect(Object.keys(stored()).sort()).toEqual(["bastionA", "bastionB"]);
    expect(gm.get("bastionA").turn).toBe(4);
    expect(gm.get("bastionB").abandoned).toBe(true);
  });

  it("rejects when its write fails, and later writes still run", async () => {
    // Arrange: the first write is refused
    const { store, set, stored } = fakeSettings({ gone1: { ...NEW_GM_STATE } });
    set.mockRejectedValueOnce(new Error("refused"));
    const gm = settingsGmState(store);

    // Act
    const pruned = gm.prune(known);
    const updated = gm.update("bastionA", { turn: 1 });

    // Assert
    await expect(pruned).rejects.toThrow("refused");
    await updated;
    expect(gm.get("bastionA").turn).toBe(1);
    expect(Object.keys(stored())).toContain("bastionA");
  });

  it("does nothing on a world with no state yet", async () => {
    const { store, set } = fakeSettings();
    const gm = settingsGmState({ ...store, get: () => undefined });

    await gm.prune(known);

    expect(set).not.toHaveBeenCalled();
  });
});

describe("memoryGmState's prune", () => {
  it("forgets the actors that are gone", async () => {
    const gm = memoryGmState();
    await gm.update("bastionA", { turn: 2 });
    await gm.update("gone1", { turn: 5 });

    await gm.prune(known);

    expect(gm.get("bastionA").turn).toBe(2);
    expect(gm.get("gone1")).toBe(NEW_GM_STATE);
  });
});
