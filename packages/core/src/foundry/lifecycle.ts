import { ensureGeneralContainer, findBastionActor } from "./bastion-actor.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, FacilityItem, ItemDocument } from "./types.ts";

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

/** Hirelings the module hired for this room and no other room uses. */
function hirelingsToRelease(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): ActorDocument[] {
  const elsewhere = new Set(
    character.items
      .filter((i) => i.type === "facility" && i.id !== facility.id)
      .flatMap((i) => (i as FacilityItem).system.hirelings?.value ?? []),
  );
  return (facility.system.hirelings?.value ?? [])
    .filter((uuid) => !elsewhere.has(uuid))
    .map((uuid) => port.fromUuidSync(uuid) as ActorDocument | undefined)
    .filter(
      (actor): actor is ActorDocument =>
        actor !== undefined &&
        flag(actor, FLAG.role) === "hireling" &&
        flag(actor, FLAG.owner) === character.uuid,
    );
}

/**
 * A facility was removed (level-up swap, given up): its goods are kept in
 * general storage, never deleted, and the hirelings the module hired for
 * it are released. Runs on the active GM's client.
 */
export async function onFacilityDeleted(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<void> {
  const bastion = findBastionActor(character, port);
  if (bastion) await emptyRoom(bastion, facility, port);
  for (const actor of hirelingsToRelease(character, facility, port))
    await actor.delete?.();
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
          ...Object.fromEntries(removed.map((user) => [`-=${user}`, null])),
        },
      });
    }),
  );
  const failed = results.find(
    (r): r is PromiseRejectedResult => r.status === "rejected",
  );
  if (failed) throw failed.reason;
}
