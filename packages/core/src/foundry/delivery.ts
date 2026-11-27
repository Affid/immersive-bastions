import { MODULE_ID } from "../constants.ts";
import type { ItemResult } from "../domain/completion.ts";
import { ensureBastionActor, ensureRoomContainer } from "./bastion-actor.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, FacilityItem, ItemDocument } from "./types.ts";

export interface Delivery {
  readonly target: "bastion" | "owner";
  readonly items: readonly ItemResult[];
  readonly gold: number;
}

interface Destination {
  readonly actor: ActorDocument;
  /** The container items go into; none for the owner's own inventory. */
  readonly containerId?: string;
}

async function destinationFor(
  target: Delivery["target"],
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<Destination> {
  if (target === "owner") return { actor: character };
  const bastion = await ensureBastionActor(character, port);
  const container = await ensureRoomContainer(bastion, facility);
  return { actor: bastion, containerId: container.id };
}

const containerOf = (item: ItemDocument): unknown =>
  (item.system as { container?: unknown }).container ?? undefined;

const quantityOf = (item: ItemDocument): number => {
  const q = (item.system as { quantity?: unknown }).quantity;
  return typeof q === "number" ? q : 1;
};

async function deliverItem(
  result: ItemResult,
  where: Destination,
  port: FoundryPort,
): Promise<void> {
  const existing = where.actor.items.find(
    (i) =>
      flag(i, FLAG.source) === result.uuid &&
      containerOf(i) === where.containerId,
  );
  if (existing) {
    await existing.update({
      "system.quantity": quantityOf(existing) + result.quantity,
    });
    return;
  }
  const source = (await port.fromUuid(result.uuid)) as ItemDocument | null;
  if (!source) {
    port.notify(
      "error",
      port.localize(`${MODULE_ID}.delivery.missingItem`, { uuid: result.uuid }),
    );
    return;
  }
  const data = Object.fromEntries(
    Object.entries(source.toObject()).filter(([key]) => key !== "_id"),
  );
  const system = (data.system ?? {}) as Record<string, unknown>;
  await where.actor.createEmbeddedDocuments("Item", [
    {
      ...data,
      system: {
        ...system,
        quantity: result.quantity,
        ...(where.containerId ? { container: where.containerId } : {}),
      },
      flags: {
        ...(data.flags ?? {}),
        [MODULE_ID]: { [FLAG.source]: result.uuid },
      },
    },
  ]);
}

async function addGold(actor: ActorDocument, gold: number): Promise<void> {
  if (gold <= 0) return;
  const gp = actor.system.currency?.gp ?? 0;
  await actor.update({ "system.currency.gp": gp + gold });
}

/**
 * Puts a finished order's results where the setting says: the room's
 * container and the bastion's purse, or the owner's own inventory.
 * Identical items stack.
 */
export async function deliver(
  delivery: Delivery,
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<void> {
  const where = await destinationFor(
    delivery.target,
    character,
    facility,
    port,
  );
  for (const result of delivery.items) await deliverItem(result, where, port);
  await addGold(where.actor, delivery.gold);
}
