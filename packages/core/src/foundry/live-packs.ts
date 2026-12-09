import type { ActorDocument } from "./types.ts";

/**
 * How far a user reaches into a compendium pack, as Foundry's
 * `testUserPermission` on the pack gives it (docs/PLAN.md 8.6): nothing,
 * its content to see, or the pack to own (an owner may change what is in
 * it). The Teleportation Circle's spell must come from a pack the asker
 * sees but can't change. In the GM's services chunk.
 */
export type PackReach = "none" | "see" | "own";

export type PackAccess = (packId: string, userId: string) => PackReach;

interface PackGlobals {
  game?: {
    packs: {
      get(
        id: string,
      ):
        | { testUserPermission(user: unknown, level: string): boolean }
        | undefined;
    };
    users: { get(id: string): unknown };
  };
}

export const livePackAccess: PackAccess = (packId, userId) => {
  const game = (globalThis as unknown as PackGlobals).game;
  const pack = game?.packs.get(packId);
  const user = game?.users.get(userId);
  if (!pack || !user) return "none";
  if (pack.testUserPermission(user, "OWNER")) return "own";
  return pack.testUserPermission(user, "OBSERVER") ? "see" : "none";
};

type Seen = ActorDocument & {
  testUserPermission?(user: unknown, level: string): boolean;
};

/** Whether the user owns a world actor, as Add an NPC lists them (11). */
export function liveUserOwns(userId: string, actor: ActorDocument): boolean {
  const user = (globalThis as unknown as PackGlobals).game?.users.get(userId);
  if (!user) return false;
  return (actor as Seen).testUserPermission?.(user, "OWNER") === true;
}
