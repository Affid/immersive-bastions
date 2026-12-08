/**
 * The Staff tab's request for a free hireling place (docs/PLAN-PLAY-FIXES.md
 * 11): Hire names only the facility; Add an NPC names the actor too, a
 * world actor or one in a compendium. Read with limits on the GM's client.
 */
export interface StaffAddRequest {
  readonly roomId: string;
  readonly actorUuid?: string;
}

const ID = /^[A-Za-z0-9]{1,64}$/;
const ACTOR =
  /^(?:Compendium\.[A-Za-z0-9_-]{1,64}\.[A-Za-z0-9_-]{1,64}\.)?Actor\.[A-Za-z0-9]{1,64}$/;

export function readStaffAdd(raw: unknown): StaffAddRequest | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { roomId, actorUuid } = raw as Record<string, unknown>;
  if (typeof roomId !== "string" || !ID.test(roomId)) return undefined;
  if (actorUuid === undefined) return { roomId };
  return typeof actorUuid === "string" && ACTOR.test(actorUuid)
    ? { roomId, actorUuid }
    : undefined;
}
