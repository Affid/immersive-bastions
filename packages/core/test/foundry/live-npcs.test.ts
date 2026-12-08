import { afterEach, describe, expect, it, vi } from "vitest";
import { liveNpcs } from "../../src/foundry/live-npcs.ts";

const M = "immersive-bastions";

afterEach(() => {
  vi.unstubAllGlobals();
});

const actor = (
  name: string,
  over: { type?: string; isOwner?: boolean; flags?: object } = {},
) => ({
  name,
  uuid: `Actor.${name}`,
  type: over.type ?? "npc",
  isOwner: over.isOwner ?? true,
  getFlag: (scope: string, key: string) =>
    scope === M
      ? (over.flags as Record<string, unknown> | undefined)?.[key]
      : undefined,
});

function stubGame(isGM: boolean) {
  vi.stubGlobal("game", {
    user: { isGM },
    actors: {
      contents: [
        actor("Cook"),
        actor("Stranger", { isOwner: false }),
        actor("Hero", { type: "character" }),
        actor("Alden", {
          flags: { ownerUuid: "Actor.hero", role: "hireling" },
        }),
        actor("Broken", { flags: { role: "defender" } }),
      ],
    },
  });
}

describe("liveNpcs", () => {
  it("lists the NPCs a player owns, marking the module's own", () => {
    stubGame(false);

    expect(liveNpcs()).toEqual([
      { uuid: "Actor.Cook", name: "Cook", staff: false },
      { uuid: "Actor.Alden", name: "Alden", staff: true },
      { uuid: "Actor.Broken", name: "Broken", staff: true },
    ]);
  });

  it("lists every NPC for a GM, and none before the game", () => {
    expect(liveNpcs()).toEqual([]);

    stubGame(true);
    expect(liveNpcs().map((n) => n.name)).toEqual([
      "Cook",
      "Stranger",
      "Alden",
      "Broken",
    ]);
  });
});
