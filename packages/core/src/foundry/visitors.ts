import { MODULE_ID } from "../constants.ts";
import { roomKind } from "../domain/room-kind.ts";
import { readDeparted, sentAway, visitorLeaves } from "../domain/visitors.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import { orderRecordOf } from "./room-store.ts";
import {
  isFacility,
  itemsOf,
  type ActorDocument,
  type ItemDocument,
} from "./types.ts";

/**
 * Visitors an attack sends away (docs/PLAN-FAERUN-ROOMS.md 3.2), on the
 * active GM's client, in the GM's chunk: after an attack's card, each
 * room whose running order has a visitor is marked on the bastion with
 * its order record's issue time; the order's end takes the mark. An
 * order with no record (a macro's, one held at adoption) is never
 * marked. A bastion flag, so the turn log keeps it and Undo last turn
 * puts it back.
 */
const DEPARTED = `flags.${MODULE_ID}.${FLAG.departed}`;

/** The issue time a mark is compared with; none for an unrecorded order. */
const issuedAt = (
  bastion: ActorDocument,
  facilityId: string,
): number | undefined => orderRecordOf(bastion, facilityId)?.issuedAt;

/**
 * The GM's turn count the order was recorded in, which the entry's
 * reader leaves out; undefined when the record has none.
 */
function issueTurn(
  bastion: ActorDocument,
  facilityId: string,
): number | undefined {
  const records = flag(bastion, FLAG.orderRecords);
  const record =
    typeof records === "object" &&
    records !== null &&
    Object.hasOwn(records, facilityId)
      ? (records as Readonly<Record<string, { turn?: unknown }>>)[facilityId]
      : undefined;
  const turn = record?.turn;
  return Number.isSafeInteger(turn) ? (turn as number) : undefined;
}

/** The room's mark if the attack sends its recorded order's visitor away. */
function markOf(
  item: ItemDocument,
  bastion: ActorDocument,
  turn: number | undefined,
): readonly (readonly [string, number])[] {
  if (!isFacility(item)) return [];
  const issued = issuedAt(bastion, item.id);
  const leaves =
    issued !== undefined &&
    visitorLeaves(roomKind(item), item.system.progress, {
      attack: turn,
      issued: issueTurn(bastion, item.id),
    });
  return leaves ? [[`${DEPARTED}.${item.id}`, issued]] : [];
}

/** `turn`: the GM's turn count the attack belongs to, when known. */
export async function visitorsAttacked(
  character: ActorDocument,
  bastion: ActorDocument,
  turn?: number,
): Promise<void> {
  const marks = itemsOf(character).flatMap((item) =>
    markOf(item, bastion, turn),
  );
  if (marks.length > 0) await bastion.update(Object.fromEntries(marks));
}

/**
 * At the order's end: whether an attack sent its visitor away. The mark
 * goes either way, so one left from an older order never counts.
 */
export async function takeDeparted(
  bastion: ActorDocument,
  facilityId: string,
): Promise<boolean> {
  const departed = readDeparted(flag(bastion, FLAG.departed));
  if (!Object.hasOwn(departed, facilityId)) return false;
  await bastion.update({ [`${DEPARTED}.${facilityId}`]: deletion() });
  return sentAway(departed, facilityId, issuedAt(bastion, facilityId));
}
