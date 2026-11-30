import { ensureGeneralContainer, findBastionActor } from "./bastion-actor.ts";
import { flag, FLAG } from "./flags.ts";
import { MODULE_ID } from "../constants.ts";
import { isOpen, transition } from "../domain/ledger.ts";
import { readArmy } from "../domain/war-room.ts";
import { deliver } from "./delivery.ts";
import { readLedger } from "./flags.ts";
import { forgetRoomRecords, lockedOf, pendingOf } from "./room-store.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, FacilityItem, ItemDocument } from "./types.ts";
import { letGo } from "./staff-release.ts";
import { forgetRoom } from "./week-plan-store.ts";
import { deletion } from "./deletion.ts";

const containerOf = (item: ItemDocument): unknown =>
  (item.system as { container?: unknown }).container;

/** The room's goods go to general storage; then its empty container goes. */
async function emptyRoom(
  bastion: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<void> {
  const room = bastion.items.find(
    (i) => i.type === "container" && flag(i, FLAG.facility) === facility.uuid,
  );
  if (!room) return;
  const goods = bastion.items.filter((i) => containerOf(i) === room.id);
  if (goods.length > 0) {
    const general = await ensureGeneralContainer(bastion, port);
    await bastion.updateEmbeddedDocuments(
      "Item",
      goods.map((g) => ({ _id: g.id, "system.container": general.id })),
    );
  }
  await room.delete?.();
}

/** Staff kinds that go with their room; the shared defender actor stays. */
const RELEASED_ROLES: ReadonlySet<unknown> = new Set([
  "hireling",
  "lieutenant",
  "creature",
]);

const placedIn = (facility: FacilityItem): readonly string[] => [
  ...(facility.system.hirelings?.value ?? []),
  ...(facility.system.defenders?.value ?? []),
];

/** The module's staff of this room that no other room uses. */
function staffToRelease(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): ActorDocument[] {
  const elsewhere = new Set(
    (
      character.items.filter(
        (i) => i.type === "facility" && i.id !== facility.id,
      ) as FacilityItem[]
    ).flatMap(placedIn),
  );
  return [...new Set(placedIn(facility))]
    .filter((uuid) => !elsewhere.has(uuid))
    .map((uuid) => port.fromUuidSync(uuid) as ActorDocument | undefined)
    .filter(
      (actor): actor is ActorDocument =>
        actor !== undefined &&
        RELEASED_ROLES.has(flag(actor, FLAG.role)) &&
        flag(actor, FLAG.owner) === character.uuid,
    );
}

/** A removed War Room's army goes with it. */
async function disbandWith(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<void> {
  const army = readArmy(flag(facility, FLAG.army));
  const actor = army ? port.getActor(army.actorId) : undefined;
  if (
    actor &&
    flag(actor, FLAG.role) === "army" &&
    flag(actor, FLAG.owner) === character.uuid
  )
    await actor.delete?.();
}

/**
 * What the deleted facility still held in its flags: finished results not
 * yet delivered go to general storage; locked results are delivered if
 * paid and forfeited if not; an order waiting for payment is refunded,
 * since no money was taken. The GM hears what happened.
 */
async function settleLeftovers(
  character: ActorDocument,
  facility: FacilityItem,
  bastion: ActorDocument,
  port: FoundryPort,
): Promise<void> {
  for (const pending of pendingOf(bastion, facility.id))
    if (pending.confirmed)
      await deliver(
        {
          target: "general",
          items: pending.items.slice(pending.delivered),
          gold: pending.gold,
        },
        character,
        facility,
        port,
      );
  const ledger = readLedger(bastion);
  const batch = lockedOf(bastion, facility.id);
  const owed = batch ? ledger[batch.ledgerId] : undefined;
  if (batch && owed && !isOpen(owed))
    await deliver(
      { target: "general", items: batch.items, gold: 0 },
      character,
      facility,
      port,
    );
  for (const entry of Object.values(ledger).filter(
    (e) => e.facilityId === facility.id && isOpen(e),
  )) {
    const closed = transition(
      entry,
      entry.status === "locked" ? "forfeited" : "refunded",
      port.worldTime(),
    );
    await bastion.setFlag(MODULE_ID, `ledger.${entry.id}`, closed);
    port.notify(
      "warn",
      port.localize(`${MODULE_ID}.repair.closed`, {
        facility: facility.name,
        status: closed.status,
      }),
    );
  }
}

/**
 * A facility was removed (level-up swap, given up): its goods are kept in
 * general storage, never deleted, results it still held are settled, and
 * the staff the module brought in for it are released. Runs on the active
 * GM's client, in the same queue as the character's deliveries.
 */
export async function onFacilityDeleted(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<void> {
  const bastion = findBastionActor(character, port);
  if (bastion) {
    await settleLeftovers(character, facility, bastion, port);
    await emptyRoom(bastion, facility, port);
    await forgetRoomRecords(bastion, facility.id);
  }
  await forgetRoom(character, facility.id);
  for (const actor of staffToRelease(character, facility, port))
    await letGo(actor, character, port);
  await disbandWith(character, facility, port);
}

/**
 * The module's staff follow the character's ownership, as its bastion
 * does. Each actor is updated on its own, so one failure doesn't leave
 * the others with access the character no longer gives.
 */
export async function syncStaffOwnership(
  character: ActorDocument,
  staff: readonly ActorDocument[],
): Promise<void> {
  const mine = staff.filter(
    (actor) =>
      flag(actor, FLAG.owner) === character.uuid &&
      typeof flag(actor, FLAG.role) === "string",
  );
  const results = await Promise.allSettled(
    mine.map((actor) => {
      const removed = Object.keys(actor.ownership).filter(
        (user) => !(user in character.ownership),
      );
      return actor.update({
        ownership: {
          ...character.ownership,
          ...Object.fromEntries(removed.map((user) => [user, deletion()])),
        },
      });
    }),
  );
  const failed = results.find(
    (r): r is PromiseRejectedResult => r.status === "rejected",
  );
  if (failed) throw failed.reason;
}
