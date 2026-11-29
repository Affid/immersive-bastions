import { MODULE_ID } from "../constants.ts";
import type { ItemResult } from "../domain/completion.ts";
import {
  ensureBastionActor,
  ensureGeneralContainer,
  ensureRoomContainer,
} from "./bastion-actor.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, FacilityItem, ItemDocument } from "./types.ts";

export interface Delivery {
  /** "general": the bastion's general storage, for a room that is gone. */
  readonly target: "bastion" | "owner" | "general";
  readonly items: readonly ItemResult[];
  readonly gold: number;
}

export interface Destination {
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
  const container =
    target === "general"
      ? await ensureGeneralContainer(bastion, port)
      : await ensureRoomContainer(bastion, facility);
  return { actor: bastion, containerId: container.id };
}

const containerOf = (item: ItemDocument): unknown =>
  (item.system as { container?: unknown }).container ?? undefined;

const quantityOf = (item: ItemDocument): number => {
  const q = (item.system as { quantity?: unknown }).quantity;
  return typeof q === "number" ? q : 1;
};

export async function deliverItem(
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
  const found = await port.fromUuid(result.uuid);
  const source =
    (found as { documentName?: unknown } | null)?.documentName === "Item"
      ? (found as ItemDocument)
      : undefined;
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

/** Gold into an actor's coins, in one update. */
export async function addGold(
  actor: ActorDocument,
  gold: number,
): Promise<void> {
  if (gold <= 0) return;
  const gp = actor.system.currency?.gp ?? 0;
  await actor.update({ "system.currency.gp": gp + gold });
}

/**
 * Puts a finished order's results where the setting says: the room's
 * container and the bastion's purse, or the owner's own inventory.
 * Identical items stack. `from` skips items delivered before an
 * interruption; `onItem` hears how many are done after each one.
 */
export async function deliver(
  delivery: Delivery,
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
  progress: {
    readonly from?: number;
    readonly onItem?: (done: number) => Promise<void>;
  } = {},
): Promise<void> {
  const where = await destinationFor(
    delivery.target,
    character,
    facility,
    port,
  );
  const from = progress.from ?? 0;
  for (const [index, result] of delivery.items.entries()) {
    if (index < from) continue;
    await deliverItem(result, where, port);
    await progress.onItem?.(index + 1);
  }
  await addGold(where.actor, delivery.gold);
}
