import { MODULE_ID } from "../constants.ts";
import {
  planMove,
  ROOM_LIMIT,
  unassigned,
  withoutEntry,
  type MoveRefusal,
  type MoveTarget,
  type RoomSlots,
  type SlotEntry,
} from "../domain/roster.ts";
import {
  absentRefusal,
  type OrderRefusal,
  type Presence,
} from "../domain/turn-mode.ts";
import { MAX_SOLDIERS, upkeepGp, type Army } from "../domain/war-room.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { letGo } from "./staff-release.ts";
import { armyOf } from "./troops.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * The roster (docs/PLAN.md, 8.4): who works in which room of one
 * character's bastion, and moving, swapping and dismissing them. The
 * native slot arrays stay the only record of who is where.
 */

export type StaffRole =
  "hireling" | "defender" | "lieutenant" | "creature" | "army";

const ROLES: ReadonlySet<string> = new Set([
  "hireling",
  "defender",
  "lieutenant",
  "creature",
  "army",
]);
/** Roles whose actor goes once dismissed; the shared defender actor stays. */
const RETIRING: ReadonlySet<string> = new Set([
  "hireling",
  "lieutenant",
  "creature",
  "army",
]);

export interface RosterPerson {
  readonly uuid: string;
  readonly name: string;
  readonly img: string | null;
  readonly role: StaffRole | "other";
  readonly status: "departed" | "dead" | null;
  /** One of the module's staff actors for this character. */
  readonly own: boolean;
  /** False for the module's creature whose owner keeps it out of attacks. */
  readonly defends: boolean;
}

/** A War Room's army, as the roster shows it. */
export interface RosterArmy {
  readonly roomId: string;
  readonly name: string;
  readonly guards: number;
  readonly horses: number;
  /** What feeding it costs each day. */
  readonly upkeepGp: number;
}

export interface RosterData {
  readonly rooms: readonly RoomSlots[];
  readonly people: ReadonlyMap<string, RosterPerson>;
  /** The module's staff found in no room (lost, dismissed, left over). */
  readonly unplaced: readonly string[];
  readonly armies: readonly RosterArmy[];
}

export interface RosterDeps {
  readonly port: FoundryPort;
  readonly isGM: () => boolean;
  /** The character's owner or a GM. */
  readonly canManage: (character: ActorDocument) => boolean;
  /** Where the character is, as the turn engine sees it. */
  readonly presence: (character: ActorDocument) => Presence;
  /** Whether an active GM is connected to delete dismissed actors. */
  readonly gmOnline: () => boolean;
  /** Whether that user owns the actor (or is a GM). */
  readonly userOwns: (actor: ActorDocument, userId: string) => boolean;
}

export type StaffRefusal = "forbidden" | Exclude<OrderRefusal, "maintain">;
export type MoveOutcome = "moved" | MoveRefusal | StaffRefusal;
export type DismissOutcome = "dismissed" | "gone" | "no-gm" | StaffRefusal;

export interface DismissTarget {
  readonly roomId: string;
  readonly prop: "hirelings" | "defenders";
  readonly index: number;
  readonly uuid: string;
}

const T = `${MODULE_ID}.roster`;

function roomOf(facility: FacilityItem): RoomSlots {
  const { hirelings, defenders } = facility.system;
  return {
    id: facility.id,
    name: facility.name,
    subtype: roomKind(facility),
    hirelings: [...(hirelings?.value ?? [])],
    hirelingMax: hirelings?.max ?? 0,
    defenders: [...(defenders?.value ?? [])],
    defenderMax: defenders?.max ?? 0,
  };
}

/** The character's rooms that house staff, or have some anyway. */
export function roomsOf(character: ActorDocument): readonly RoomSlots[] {
  return (character.items.filter(isFacility) as FacilityItem[])
    .map(roomOf)
    .filter(
      (r) =>
        r.hirelingMax > 0 ||
        r.defenderMax > 0 ||
        r.hirelings.length > 0 ||
        r.defenders.length > 0,
    );
}

const roleOf = (actor: ActorDocument): string => {
  const role = flag(actor, FLAG.role);
  return typeof role === "string" && ROLES.has(role) ? role : "other";
};

const isOwnStaff = (actor: ActorDocument, character: ActorDocument): boolean =>
  flag(actor, FLAG.owner) === character.uuid && roleOf(actor) !== "other";

function statusOf(actor: ActorDocument): RosterPerson["status"] {
  const status = flag(actor, FLAG.status);
  return status === "departed" || status === "dead" ? status : null;
}

function person(
  uuid: string,
  character: ActorDocument,
  port: FoundryPort,
): RosterPerson {
  const actor = port.fromUuidSync(uuid) as ActorDocument | undefined;
  if (!actor || typeof actor.name !== "string")
    return {
      uuid,
      name: port.localize(`${T}.unknown`),
      img: null,
      role: "other",
      status: null,
      own: false,
      defends: true,
    };
  const own = isOwnStaff(actor, character);
  return {
    uuid,
    name: actor.name,
    img: typeof actor.img === "string" ? actor.img : null,
    role: own ? (roleOf(actor) as StaffRole) : "other",
    status: own ? statusOf(actor) : null,
    own,
    defends: !own || flag(actor, FLAG.defends) !== false,
  };
}

/** Everyone in the character's bastion, room by room. */
export function readRoster(
  character: ActorDocument,
  deps: Pick<RosterDeps, "port">,
): RosterData {
  const rooms = roomsOf(character);
  const staff = deps.port
    .staffOf(character)
    .filter((a) => isOwnStaff(a, character));
  // Only what the roster shows is looked up; a forged list can be long.
  const uuids = new Set([
    ...rooms.flatMap((r) => [
      ...r.hirelings.slice(0, ROOM_LIMIT),
      ...r.defenders.slice(0, ROOM_LIMIT),
    ]),
    ...staff.map((a) => a.uuid),
  ]);
  // The shared defender and the army are kept by flags, not by slots.
  const loose = staff
    .filter((a) => RETIRING.has(roleOf(a)) && roleOf(a) !== "army")
    .map((a) => a.uuid);
  return {
    rooms,
    people: new Map(
      [...uuids].map((uuid) => [uuid, person(uuid, character, deps.port)]),
    ),
    unplaced: unassigned(loose, rooms),
    armies: armiesOf(character, deps.port),
  };
}

const facilityById = (
  character: ActorDocument,
  id: string,
): FacilityItem | undefined => {
  const item = character.items.get(id);
  return isFacility(item) ? item : undefined;
};

/** The War Rooms' armies whose actors still exist. */
function armiesOf(
  character: ActorDocument,
  port: FoundryPort,
): readonly RosterArmy[] {
  return (character.items.filter(isFacility) as FacilityItem[]).flatMap(
    (facility) => {
      const army = armyOf(facility, port);
      const actor = army ? port.getActor(army.actorId) : undefined;
      if (!army || !actor) return [];
      return [
        {
          roomId: facility.id,
          name: actor.name,
          guards: army.guards,
          horses: army.horses,
          upkeepGp: upkeepGp(1, army),
        },
      ];
    },
  );
}

/** Why this user can't move or dismiss the character's staff now. */
export function staffRefusal(
  character: ActorDocument,
  deps: RosterDeps,
): StaffRefusal | undefined {
  if (deps.isGM()) return undefined;
  if (!deps.canManage(character)) return "forbidden";
  return absentRefusal(deps.presence(character));
}

/** Moves or swaps a hireling, checked against the rooms as they are now. */
export async function moveStaff(
  character: ActorDocument,
  from: SlotEntry,
  to: MoveTarget,
  deps: RosterDeps,
): Promise<MoveOutcome> {
  const refused = staffRefusal(character, deps);
  if (refused) return refused;
  const plan = planMove(roomsOf(character), from, to);
  if (!plan.ok) return plan.reason;
  // Both rooms in one update, so nobody is ever in two rooms or none.
  await character.updateEmbeddedDocuments(
    "Item",
    plan.changes.map((c) => ({
      _id: c.roomId,
      "system.hirelings.value": [...c.hirelings],
    })),
  );
  return "moved";
}

const placements = (uuid: string, rooms: readonly RoomSlots[]): number =>
  rooms
    .flatMap((r) => [...r.hirelings, ...r.defenders])
    .filter((u) => u === uuid).length;

/** The module's own staff actor of this character that may be let go. */
function retiring(
  uuid: string,
  character: ActorDocument,
  port: FoundryPort,
): ActorDocument | undefined {
  const actor = port.fromUuidSync(uuid) as ActorDocument | undefined;
  return actor && isOwnStaff(actor, character) && RETIRING.has(roleOf(actor))
    ? actor
    : undefined;
}

/**
 * A GM lets the actor go (deleted, or kept if it was linked); a player
 * marks it for the active GM to.
 */
async function retire(
  actor: ActorDocument,
  character: ActorDocument,
  deps: RosterDeps,
): Promise<void> {
  if (deps.isGM()) {
    await letGo(actor, character, deps.port);
    return;
  }
  // An unchanged flag sends no update, so the GM's client wouldn't hear it.
  if (statusOf(actor) === "departed")
    await actor.unsetFlag(MODULE_ID, FLAG.status);
  await actor.setFlag(MODULE_ID, FLAG.status, "departed");
}

/**
 * Takes one entry out of a room's slots, by index, so duplicates and
 * other rooms are never touched. The module's own actor goes too once it
 * has no room left; anyone else's actor only leaves the slot.
 */
export async function dismissEntry(
  character: ActorDocument,
  target: DismissTarget,
  deps: RosterDeps,
): Promise<DismissOutcome> {
  const refused = staffRefusal(character, deps);
  if (refused) return refused;
  const rooms = roomsOf(character);
  const room = rooms.find((r) => r.id === target.roomId);
  const next = room
    ? withoutEntry(room[target.prop], target.index, target.uuid)
    : undefined;
  if (!room || !next) return "gone";
  const actor = retiring(target.uuid, character, deps.port);
  const goes = actor !== undefined && placements(target.uuid, rooms) === 1;
  if (goes && !deps.isGM() && !deps.gmOnline()) return "no-gm";
  await character.updateEmbeddedDocuments("Item", [
    { _id: room.id, [`system.${target.prop}.value`]: [...next] },
  ]);
  if (goes) await retire(actor, character, deps);
  return "dismissed";
}

/** Lets go of one of the module's staff that has no room. */
export async function dismissUnplaced(
  character: ActorDocument,
  uuid: string,
  deps: RosterDeps,
): Promise<DismissOutcome> {
  const refused = staffRefusal(character, deps);
  if (refused) return refused;
  const actor = retiring(uuid, character, deps.port);
  if (!actor || placements(uuid, roomsOf(character)) > 0) return "gone";
  if (!deps.isGM() && !deps.gmOnline()) return "no-gm";
  await retire(actor, character, deps);
  return "dismissed";
}

/**
 * The module keeps its staff owned exactly like their character, and
 * players can't change ownership: an NPC owned otherwise, such as a pet
 * shared with another player, isn't the module's to delete.
 */
function ownedLike(actor: ActorDocument, character: ActorDocument): boolean {
  const a = Object.entries(actor.ownership).filter(([, level]) => level > 0);
  const b = Object.entries(character.ownership).filter(([, l]) => l > 0);
  return (
    a.length === b.length &&
    a.every(([user, level]) => character.ownership[user] === level)
  );
}

const departedIn = (changes: object): boolean => {
  const flags = (changes as { flags?: Record<string, unknown> }).flags;
  const mine = flags?.[MODULE_ID] as Record<string, unknown> | undefined;
  return mine?.[FLAG.status] === "departed";
};

/**
 * On the active GM's client: lets go of a staff actor its owner dismissed.
 * Only the module's staff of a character the dismissing user owns, and
 * only once no room holds it, so a forged flag can't remove anyone else.
 */
export async function onStaffDeparted(
  actor: ActorDocument,
  changes: object,
  userId: string,
  deps: RosterDeps,
): Promise<void> {
  if (!deps.port.isActiveGM() || !departedIn(changes)) return;
  if (actor.type !== "npc" || statusOf(actor) !== "departed") return;
  if (!RETIRING.has(roleOf(actor))) return;
  const ownerUuid = flag(actor, FLAG.owner);
  const character =
    typeof ownerUuid === "string"
      ? (deps.port.fromUuidSync(ownerUuid) as ActorDocument | undefined)
      : undefined;
  if (character?.type !== "character" || !deps.userOwns(character, userId))
    return;
  if (!ownedLike(actor, character)) return;
  if (placements(actor.uuid, roomsOf(character)) > 0) return;
  await letGo(actor, character, deps.port);
}

/** Sends a War Room's army home: its flag goes, and its actor with it. */
export async function disbandArmy(
  character: ActorDocument,
  roomId: string,
  deps: RosterDeps,
): Promise<DismissOutcome> {
  const refused = staffRefusal(character, deps);
  if (refused) return refused;
  const facility = facilityById(character, roomId);
  const army = facility ? armyOf(facility, deps.port) : undefined;
  const actor = army ? deps.port.getActor(army.actorId) : undefined;
  if (!facility || !actor) return "gone";
  if (!deps.isGM() && !deps.gmOnline()) return "no-gm";
  await facility.unsetFlag(MODULE_ID, FLAG.army);
  if (isOwnStaff(actor, character)) await retire(actor, character, deps);
  return "dismissed";
}

/** The GM records the army's losses; it never keeps more horses than guards. */
export async function setArmyHeadcount(
  character: ActorDocument,
  roomId: string,
  guards: number,
  deps: RosterDeps,
): Promise<"moved" | "gone" | "forbidden"> {
  if (!deps.isGM()) return "forbidden";
  const facility = facilityById(character, roomId);
  const army = facility ? armyOf(facility, deps.port) : undefined;
  if (!facility || !army || !Number.isInteger(guards)) return "gone";
  if (guards < 1 || guards > MAX_SOLDIERS) return "gone";
  const next: Army = { ...army, guards, horses: Math.min(army.horses, guards) };
  await facility.setFlag(MODULE_ID, FLAG.army, next);
  return "moved";
}
