import { roomKind } from "../domain/room-kind.ts";
import { freeHirelingSlots } from "../domain/roster.ts";
import { readStaffAdd } from "../domain/staff-add.ts";
import { absentRefusal } from "../domain/turn-mode.ts";
import { WAR_ROOM } from "../domain/war-room.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { GmStateStore } from "./gm-state.ts";
import { hireOne, staffQueue } from "./staff.ts";
import {
  npcSource,
  type NpcDeps,
  type NpcRefusal,
  type NpcSource,
} from "./staff-add-npc.ts";
import { presenceOf } from "./turn-engine.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * A free hireling place filled on request (docs/PLAN-PLAY-FIXES.md 11),
 * on the active GM's client, in the GM's services chunk, inside the
 * character's queue: who asks was checked before. It reads the facility
 * and its free places itself, with the same rules as moves: Hire makes a
 * hireling, Add an NPC puts in the one asked for (staff-add-npc.ts).
 */

export interface StaffAddDeps extends NpcDeps {
  /** What only the GM decides about each bastion: out of commission. */
  readonly gmState: GmStateStore;
}

/** What the asking client is told when the request was understood. */
export type StaffAddOutcome =
  | "hired"
  | "added"
  | "full"
  | "fixed"
  | "away"
  | "out-of-commission"
  | NpcRefusal;

const said = (value: StaffAddOutcome): GmAnswer => ({ ok: true, value });

/** The facility's free hireling places, counted as moves count them. */
function freePlaces(facility: FacilityItem): number {
  const hirelings = facility.system.hirelings;
  return freeHirelingSlots({
    id: facility.id,
    name: facility.name,
    subtype: roomKind(facility),
    hirelings: hirelings?.value ?? [],
    hirelingMax: hirelings?.max ?? 0,
    defenders: [],
    defenderMax: 0,
  });
}

/** Why the facility takes nobody now, if it doesn't. */
function placeRefusal(facility: FacilityItem): StaffAddOutcome | undefined {
  if (roomKind(facility) === WAR_ROOM) return "fixed";
  return freePlaces(facility) > 0 ? undefined : "full";
}

/**
 * Into the free place, if it is still free once the facility's staffing
 * turn comes, so auto-staffing and a request never fill it twice.
 */
function fill(
  facility: FacilityItem,
  source: NpcSource,
  done: "hired" | "added",
): Promise<StaffAddOutcome> {
  return staffQueue(facility.uuid, async () => {
    if (freePlaces(facility) === 0) return "full";
    const uuid = await source.make();
    if (uuid === undefined) return "gone";
    const value = facility.system.hirelings?.value ?? [];
    await facility.update({ "system.hirelings.value": [...value, uuid] });
    return done;
  });
}

/** A new hireling, named as auto-staffing names them; or the NPC asked for. */
async function fillFor(
  character: ActorDocument,
  facility: FacilityItem,
  actorUuid: string | undefined,
  caller: Caller,
  deps: StaffAddDeps,
): Promise<StaffAddOutcome> {
  if (actorUuid === undefined) {
    const make = async () =>
      (await hireOne(character, facility, deps.port)).uuid;
    return fill(facility, { make }, "hired");
  }
  const source = await npcSource(character, actorUuid, caller, deps);
  return typeof source === "string" ? source : fill(facility, source, "added");
}

export async function addStaff(
  owned: Owned,
  raw: unknown,
  caller: Caller,
  deps: StaffAddDeps,
): Promise<GmAnswer> {
  const request = readStaffAdd(raw);
  if (!request) return refused("malformed");
  const { character } = owned;
  const absent = caller.isGM
    ? undefined
    : absentRefusal(presenceOf(owned.bastion, { gm: deps.gmState }));
  if (absent) return said(absent);
  const facility = character.items.get(request.roomId);
  if (!isFacility(facility)) return said("gone");
  const closed = placeRefusal(facility);
  if (closed) return said(closed);
  return said(
    await fillFor(character, facility, request.actorUuid, caller, deps),
  );
}
