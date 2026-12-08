import { MODULE_ID } from "../constants.ts";
import { FLAG } from "./flags.ts";
import type { NpcChoice } from "./roster-wiring.ts";

/**
 * The world's NPC actors for the Staff tab's Add an NPC list
 * (docs/PLAN-PLAY-FIXES.md 11): those the user owns, every one for a GM.
 * In the Bastion window's chunk.
 */

interface NpcLike {
  readonly type: string;
  readonly uuid: string;
  readonly name: string;
  readonly isOwner?: boolean;
  getFlag(scope: string, key: string): unknown;
}

interface NpcGlobals {
  game?: {
    readonly user?: { readonly isGM?: boolean };
    readonly actors?: { readonly contents?: readonly NpcLike[] };
  };
}

/** One of the module's actors carries its owner or role flag. */
const isStaff = (actor: NpcLike): boolean =>
  actor.getFlag(MODULE_ID, FLAG.owner) !== undefined ||
  actor.getFlag(MODULE_ID, FLAG.role) !== undefined;

export function liveNpcs(): readonly NpcChoice[] {
  const game = (globalThis as unknown as NpcGlobals).game;
  const gm = game?.user?.isGM === true;
  return (game?.actors?.contents ?? [])
    .filter((a) => a.type === "npc" && (gm || a.isOwner === true))
    .map((a) => ({ uuid: a.uuid, name: a.name, staff: isStaff(a) }));
}
