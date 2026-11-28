import { MODULE_ID } from "../constants.ts";
import { recordFor } from "../domain/order-record.ts";
import { readRecruitChoice } from "../domain/recruit.ts";
import { isRunning } from "../domain/room-order.ts";
import { bastionOwnership, findBastionActor } from "./bastion-actor.ts";
import {
  flag,
  FLAG,
  readLedger,
  readLockedValue,
  readPendingValues,
  SCHEMA_VERSION,
} from "./flags.ts";
import { roomOrderOf } from "./order-facts.ts";
import type { FoundryPort } from "./port.ts";
import { orderRecordOf } from "./room-store.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";
import { WEEK_PLAN_FLAG } from "./week-plan-store.ts";

/**
 * Schema 2 (docs/PLAN.md 9): players become Observers of their bastion
 * actor, and what lived on the player's facilities moves to the bastion,
 * which only the GM's client writes. Running orders are accepted as they
 * are (choice C8). On the active GM's client, before anything else.
 */

export interface MigrationDeps {
  readonly port: FoundryPort;
  readonly gmIds: () => readonly string[];
  readonly onError: (error: unknown) => void;
}

interface Moved {
  readonly locked: number;
  readonly deliveries: number;
  readonly records: number;
}

const flags = `flags.${MODULE_ID}`;

/** The record of a running order, with its ledger entry when it has one. */
function runningRecord(
  facility: FacilityItem,
  bastion: ActorDocument,
  port: FoundryPort,
): object | undefined {
  const room = roomOrderOf(facility);
  if (!isRunning(room) || orderRecordOf(bastion, facility.id)) return undefined;
  const entry = Object.values(readLedger(bastion))
    .filter(
      (e) =>
        e.facilityId === facility.id &&
        e.source === "order" &&
        e.order === room.order,
    )
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  const recruit =
    room.order === "recruit"
      ? (readRecruitChoice(flag(facility, FLAG.recruit)) ?? null)
      : null;
  return recordFor(room, {
    entryId: entry?.id ?? null,
    costGp: entry?.amountGp ?? 0,
    recruit,
    issuedAt: entry?.createdAt ?? port.worldTime(),
    by: port.userId(),
  });
}

/** One facility's part of the bastion's update; nothing written yet. */
function collectRoom(
  facility: FacilityItem,
  bastion: ActorDocument,
  port: FoundryPort,
): { readonly update: object; readonly moved: Moved } {
  const locked = readLockedValue(flag(facility, FLAG.lockedBatch));
  const pending = readPendingValues(flag(facility, FLAG.pendingDeliveries));
  const record = runningRecord(facility, bastion, port);
  const id = facility.id;
  const update = {
    ...(locked ? { [`${flags}.${FLAG.lockedResults}.${id}`]: locked } : {}),
    ...Object.fromEntries(
      pending.map(({ key, ...rest }) => [
        `${flags}.${FLAG.deliveries}.${id}.${key}`,
        rest,
      ]),
    ),
    ...(record ? { [`${flags}.${FLAG.orderRecords}.${id}`]: record } : {}),
  };
  const moved = {
    locked: locked ? 1 : 0,
    deliveries: pending.length,
    records: record ? 1 : 0,
  };
  return { update, moved };
}

/** Schema 1's flags on a facility, once their data is safe on the bastion. */
async function clearRoomFlags(facility: FacilityItem): Promise<void> {
  await facility.update({
    [`${flags}.-=${FLAG.lockedBatch}`]: null,
    [`${flags}.-=${FLAG.pendingDeliveries}`]: null,
    [`${flags}.-=${FLAG.awaitingPayment}`]: null,
  });
}

const add = (a: Moved, b: Moved): Moved => ({
  locked: a.locked + b.locked,
  deliveries: a.deliveries + b.deliveries,
  records: a.records + b.records,
});

const NOTHING: Moved = { locked: 0, deliveries: 0, records: 0 };

async function migrateOne(
  character: ActorDocument,
  bastion: ActorDocument,
  port: FoundryPort,
): Promise<Moved> {
  const rooms = character.items.filter(isFacility) as FacilityItem[];
  const parts = rooms.map((room) => collectRoom(room, bastion, port));
  const update = Object.assign({}, ...parts.map((p) => p.update)) as object;
  const moved = parts.reduce((sum, p) => add(sum, p.moved), NOTHING);
  const plan = flag(bastion, WEEK_PLAN_FLAG);
  if (typeof plan === "object" && plan !== null)
    await character.setFlag(MODULE_ID, WEEK_PLAN_FLAG, plan);
  // One update moves the data: if it fails, the bastion stays at schema 1
  // with the facilities' flags in place, and the next login tries again.
  await bastion.update({
    ...update,
    ownership: bastionOwnership(character),
    [`${flags}.-=${WEEK_PLAN_FLAG}`]: null,
    [`${flags}.${FLAG.schemaVersion}`]: SCHEMA_VERSION,
  });
  for (const room of rooms) await clearRoomFlags(room);
  return moved;
}

function needsMigration(bastion: ActorDocument): boolean {
  const version = flag(bastion, FLAG.schemaVersion);
  return typeof version !== "number" || version < SCHEMA_VERSION;
}

async function tellGms(
  count: number,
  moved: Moved,
  deps: MigrationDeps,
): Promise<void> {
  if (count === 0) return;
  const text = deps.port.localize(`${MODULE_ID}.migration.done`, {
    count: String(count),
    locked: String(moved.locked),
    deliveries: String(moved.deliveries),
    records: String(moved.records),
  });
  await deps.port.createChatMessage({
    whisper: [...deps.gmIds()],
    content: `<div class="immersive-bastions-card"><p>${text}</p></div>`,
  });
}

/** Brings every bastion up to the current schema; one failure stops none. */
export async function migrateBastions(
  characters: readonly ActorDocument[],
  deps: MigrationDeps,
): Promise<void> {
  let count = 0;
  let moved = NOTHING;
  for (const character of characters) {
    const bastion = findBastionActor(character, deps.port);
    if (!bastion || !needsMigration(bastion)) continue;
    try {
      moved = add(moved, await migrateOne(character, bastion, deps.port));
      count += 1;
    } catch (error: unknown) {
      deps.onError(error);
    }
  }
  await tellGms(count, moved, deps);
}
