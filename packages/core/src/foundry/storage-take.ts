import { MODULE_ID } from "../constants.ts";
import { KUNDARAK_VAULT } from "../domain/khorvaire-rooms.ts";
import { roomKind } from "../domain/room-kind.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import { depositBlocked } from "./deposit.ts";
import { flag, FLAG } from "./flags.ts";
import type { GmAction } from "./gm-handlers.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { FoundryPort } from "./port.ts";
import type { ModuleSettings } from "./settings.ts";
import { isFacility, type ActorDocument, type ItemDocument } from "./types.ts";

/**
 * Taking goods out of a bastion's storage (docs/PLAN.md 8.3). Players
 * are Observers of the bastion actor, so a drag from it would only copy;
 * the drop is stopped and the GM's client moves the item: created on the
 * player's actor, then deleted from storage.
 */
export const TAKE_ACTION = "take";

const ID = /^[A-Za-z0-9]{1,64}$/;
const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;
const ITEM_UUID = /^Actor\.[A-Za-z0-9]{1,64}\.Item\.[A-Za-z0-9]{1,64}$/;

/** The character whose bastion actor holds the item, if one does. */
function bastionOwner(
  item: ItemDocument | undefined,
  port: FoundryPort,
): ActorDocument | undefined {
  const holder = item?.parent;
  const ownerUuid = holder ? flag(holder, FLAG.owner) : undefined;
  if (!holder || typeof ownerUuid !== "string") return undefined;
  const character = port.fromUuidSync(ownerUuid) as ActorDocument | undefined;
  if (character?.type !== "character") return undefined;
  return findBastionActor(character, port)?.id === holder.id
    ? character
    : undefined;
}

export interface TakeClientDeps {
  readonly port: FoundryPort;
  readonly isGM: () => boolean;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly tell: (answer: GmAnswer, key: string) => boolean;
  readonly onError: (error: unknown) => void;
}

interface DropData {
  readonly type?: unknown;
  readonly uuid?: unknown;
}

/** The dragged item, when it lies in a bastion's storage. */
function storedItem(
  data: DropData | undefined,
  port: FoundryPort,
): ItemDocument | undefined {
  if (data?.type !== "Item" || typeof data.uuid !== "string") return undefined;
  const item = port.fromUuidSync(data.uuid) as ItemDocument | undefined;
  return bastionOwner(item, port) ? item : undefined;
}

function askTake(
  item: ItemDocument,
  target: ActorDocument,
  containerId: string | null,
  deps: TakeClientDeps,
): void {
  const payload = { itemUuid: item.uuid, targetUuid: target.uuid, containerId };
  deps
    .askGm(TAKE_ACTION, payload)
    .then((answer) => deps.tell(answer, `${MODULE_ID}.take.outcome`))
    .catch(deps.onError);
}

/** Stops a player's drop out of storage and asks the GM's client instead. */
export function installTake(hooks: HookBus, deps: TakeClientDeps): void {
  hooks.on(
    "dropActorSheetData",
    (actor: ActorDocument, _sheet: unknown, data: DropData) => {
      if (deps.isGM()) return undefined;
      const item = storedItem(data, deps.port);
      if (!item || item.parent?.id === actor.id) return undefined;
      askTake(item, actor, null, deps);
      return false;
    },
  );
  hooks.on(
    "dnd5e.dropItemSheetData",
    (container: ItemDocument, _sheet: unknown, data: DropData) => {
      const target = container.parent;
      if (deps.isGM() || container.type !== "container" || !target)
        return undefined;
      const item = storedItem(data, deps.port);
      if (!item || item.parent?.id === target.id) return undefined;
      askTake(item, target, container.id, deps);
      return false;
    },
  );
}

export interface TakeDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  readonly userOwns: (userId: string, actor: ActorDocument) => boolean;
}

interface Take {
  readonly item: ItemDocument;
  readonly character: ActorDocument;
  readonly bastion: ActorDocument;
  readonly target: ActorDocument;
  readonly containerId: string | null;
}

function readTake(raw: unknown, deps: TakeDeps): Take | GmAnswer {
  const p = (raw ?? {}) as Record<string, unknown>;
  const { itemUuid, targetUuid, containerId } = p;
  if (typeof itemUuid !== "string" || !ITEM_UUID.test(itemUuid))
    return refused("malformed");
  if (typeof targetUuid !== "string" || !ACTOR_UUID.test(targetUuid))
    return refused("malformed");
  if (
    containerId !== null &&
    (typeof containerId !== "string" || !ID.test(containerId))
  )
    return refused("malformed");
  const item = deps.port.fromUuidSync(itemUuid) as ItemDocument | undefined;
  const character = bastionOwner(item, deps.port);
  const target = deps.port.fromUuidSync(targetUuid) as
    ActorDocument | undefined;
  const bastion = item?.parent;
  if (!item || !character || !bastion || !target) return refused("missing");
  return { item, character, bastion, target, containerId };
}

/** How many containers deep an item may lie inside its room's storage. */
const MAX_DEPTH = 8;

/** The facility uuid of the room storage holding the item, through containers. */
function storageRoom(
  item: ItemDocument,
  bastion: ActorDocument,
  depth = 0,
): unknown {
  const id = (item.system as { container?: unknown } | null)?.container;
  const holder = typeof id === "string" ? bastion.items.get(id) : undefined;
  if (!holder || depth >= MAX_DEPTH) return undefined;
  return flag(holder, FLAG.facility) ?? storageRoom(holder, bastion, depth + 1);
}

/**
 * Kundarak Access (docs/PLAN-KHORVAIRE-ROOMS.md 4.5): the owner reaches
 * their Vault's goods from any Kundarak bank, so they can take them while
 * away, unless an event shut the Vault down. Every other room's storage
 * stays closed.
 */
function inVault(take: Take): boolean {
  const uuid = storageRoom(take.item, take.bastion);
  const room = take.character.items.find((i) => i.uuid === uuid);
  return (
    isFacility(room) &&
    !room.system.disabled &&
    roomKind(room) === KUNDARAK_VAULT
  );
}

/** Why the caller can't take it, if they can't. */
function takeRefusal(
  take: Take,
  isGM: boolean,
  userId: string,
  deps: TakeDeps,
): string | undefined {
  if (!isGM && !deps.userOwns(userId, take.character)) return "forbidden";
  if (!isGM && !deps.userOwns(userId, take.target)) return "forbidden";
  if (take.target.id === take.bastion.id) return "forbidden";
  if (take.item.type === "container") return "container";
  if (
    take.containerId &&
    take.target.items.get(take.containerId)?.type !== "container"
  )
    return "missing";
  const blocked = depositBlocked(take.bastion, {
    settings: deps.settings,
    isGM: () => isGM,
  });
  return blocked && !inVault(take) ? "away" : undefined;
}

/** Created on the target first; if the storage copy can't go, so does the new one. */
async function move(take: Take): Promise<void> {
  // A new document: everything but the old id.
  const data = Object.fromEntries(
    Object.entries(take.item.toObject()).filter(([key]) => key !== "_id"),
  );
  const system = (data.system ?? {}) as Record<string, unknown>;
  const [created] = await take.target.createEmbeddedDocuments("Item", [
    { ...data, system: { ...system, container: take.containerId } },
  ]);
  try {
    await take.item.delete?.();
  } catch (error: unknown) {
    await created?.delete?.();
    throw error;
  }
}

/** The take with its item read again in the queue; undefined once it's gone. */
function stillStored(take: Take): Take | undefined {
  const item = take.bastion.items.get(take.item.id);
  return item ? { ...take, item } : undefined;
}

export function takeAction(deps: TakeDeps): GmAction {
  return (raw, caller) => {
    const asked = readTake(raw, deps);
    if (!("item" in asked)) return asked;
    return {
      key: asked.character.uuid,
      run: async () => {
        // A take ahead of this one in the queue may have moved it already.
        const take = stillStored(asked);
        if (!take) return refused("missing");
        const refusal = takeRefusal(take, caller.isGM, caller.id, deps);
        if (refusal === "forbidden" || refusal === "missing")
          return refused(refusal);
        if (refusal) return { ok: true, value: refusal };
        await move(take);
        return { ok: true, value: "taken" };
      },
    };
  };
}
