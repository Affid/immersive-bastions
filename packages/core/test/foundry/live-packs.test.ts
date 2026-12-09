import { afterEach, describe, expect, it, vi } from "vitest";
import { livePackAccess, liveUserOwns } from "../../src/foundry/live-packs.ts";
import type { ActorDocument } from "../../src/foundry/types.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

const LEVELS = ["NONE", "LIMITED", "OBSERVER", "OWNER"];

/** A world whose pack gives each user a level, as Foundry ranks them. */
function stubGame(levels: Readonly<Record<string, string>>) {
  const testUserPermission = vi.fn(
    (user: { id: string }, level: string) =>
      LEVELS.indexOf(levels[user.id] ?? "NONE") >= LEVELS.indexOf(level),
  );
  vi.stubGlobal("game", {
    packs: {
      get: (id: string) =>
        id === "dnd5e.spells" ? { testUserPermission } : undefined,
    },
    users: { get: (id: string) => (id === "gone" ? undefined : { id }) },
  });
  return testUserPermission;
}

describe("livePackAccess", () => {
  it("tells a pack's owner from one who only sees it, and from one who doesn't", () => {
    stubGame({ owner: "OWNER", viewer: "OBSERVER", limited: "LIMITED" });

    expect(livePackAccess("dnd5e.spells", "owner")).toBe("own");
    expect(livePackAccess("dnd5e.spells", "viewer")).toBe("see");
    expect(livePackAccess("dnd5e.spells", "limited")).toBe("none");
    expect(livePackAccess("dnd5e.spells", "stranger")).toBe("none");
  });

  it("gives nothing for a pack or a user it can't find, or before the game", () => {
    expect(livePackAccess("dnd5e.spells", "viewer")).toBe("none");

    const test = stubGame({ viewer: "OBSERVER" });
    expect(livePackAccess("world.gone", "viewer")).toBe("none");
    expect(livePackAccess("dnd5e.spells", "gone")).toBe("none");
    expect(test).not.toHaveBeenCalled();
  });
});

describe("liveUserOwns", () => {
  /** An actor that gives each user a level, as Foundry ranks them. */
  const actor = (levels: Readonly<Record<string, string>>) =>
    ({
      testUserPermission: (user: { id: string }, level: string) =>
        LEVELS.indexOf(levels[user.id] ?? "NONE") >= LEVELS.indexOf(level),
    }) as unknown as ActorDocument;

  it("is true only for an owner, for a user it finds", () => {
    stubGame({});
    const cook = actor({
      owner: "OWNER",
      viewer: "OBSERVER",
      limited: "LIMITED",
    });

    expect(liveUserOwns("owner", cook)).toBe(true);
    expect(liveUserOwns("viewer", cook)).toBe(false);
    expect(liveUserOwns("limited", cook)).toBe(false);
    expect(liveUserOwns("gone", cook)).toBe(false);
  });

  it("is false before the game, or for an actor that can't say", () => {
    expect(liveUserOwns("viewer", actor({ viewer: "OWNER" }))).toBe(false);

    stubGame({});
    expect(liveUserOwns("viewer", {} as ActorDocument)).toBe(false);
  });
});
