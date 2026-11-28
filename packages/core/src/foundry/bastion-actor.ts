import { MODULE_ID } from "../constants.ts";
import { flag, FLAG, SCHEMA_VERSION } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, FacilityItem, ItemDocument } from "./types.ts";
import { deletion } from "./deletion.ts";

/** Foundry's Owner level: may change the document. */
const OWNER = 3;

/** Whether an actor names the character as the owner of its bastion. */
function namesOwner(actor: ActorDocument, character: ActorDocument): boolean {
  return actor.type === "group" && flag(actor, FLAG.owner) === character.uuid;
}

/**
 * A bastion only the GM's client can change: no player, and not
 * everyone, at Owner. A GM's own entry doesn't count: Foundry makes the
 * user who creates a document its owner.
 */
function isTrusted(
  actor: ActorDocument,
  character: ActorDocument,
  port: FoundryPort,
): boolean {
  if (!namesOwner(actor, character)) return false;
  return Object.entries(actor.ownership).every(
    ([user, level]) =>
      level < OWNER || (user !== "default" && !port.isPlayer(user)),
  );
}

function pointedAt(
  character: ActorDocument,
  port: FoundryPort,
): ActorDocument | undefined {
  const id = flag(character, FLAG.bastionActor);
  return typeof id === "string" ? port.getActor(id) : undefined;
}

/**
 * Each character with facilities gets a bastion actor: a dnd5e group
 * actor without members, owned like the character but no more than
 * Observer. It holds a purse (its currency) and one container per room.
 * The goods stay at the bastion instead of travelling with the character.
 *
 * The owner can change the character's pointer, so a pointer that leads
 * nowhere trusted is passed over and the world's group actors searched.
 */
export function findBastionActor(
  character: ActorDocument,
  port: FoundryPort,
): ActorDocument | undefined {
  const pointed = pointedAt(character, port);
  if (pointed && isTrusted(pointed, character, port)) return pointed;
  return port.groupActors().find((a) => isTrusted(a, character, port));
}

/**
 * A schema 1 bastion, which players owned: the pointer and the
 * back-pointer, or a group actor naming the character when the pointer
 * is missing. Only the migration reads bastions this way.
 */
export function findLegacyBastion(
  character: ActorDocument,
  port: FoundryPort,
): ActorDocument | undefined {
  if (flag(character, FLAG.bastionActor) === undefined)
    return port.groupActors().find((a) => namesOwner(a, character));
  const pointed = pointedAt(character, port);
  return pointed && namesOwner(pointed, character) ? pointed : undefined;
}

/** Foundry's Observer level: sees everything, changes nothing. */
const OBSERVER = 2;

/**
 * The bastion actor's ownership: the character's users, each at most an
 * Observer. Only the GM's client changes the purse, storage and books
 * (docs/PLAN.md 9); players ask it to.
 */
export function bastionOwnership(
  character: ActorDocument,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(character.ownership).map(([user, level]) => [
      user,
      Math.min(level, OBSERVER),
    ]),
  );
}

/** Creations under way, so two at once make one actor. */
const creating = new Map<string, Promise<ActorDocument>>();

async function createBastionActor(
  character: ActorDocument,
  port: FoundryPort,
): Promise<ActorDocument> {
  const actor = await port.createActor({
    name: port.localize(`${MODULE_ID}.bastion.actorName`, {
      name: character.name,
    }),
    type: "group",
    img: "systems/dnd5e/icons/svg/items/facility.svg",
    ownership: bastionOwnership(character),
    ...(character.folder ? { folder: character.folder.id } : {}),
    flags: {
      [MODULE_ID]: {
        [FLAG.owner]: character.uuid,
        [FLAG.schemaVersion]: SCHEMA_VERSION,
      },
    },
  });
  await character.setFlag(MODULE_ID, FLAG.bastionActor, actor.id);
  return actor;
}

/** The trusted bastion, with the character's pointer put back on it. */
async function repointed(
  character: ActorDocument,
  bastion: ActorDocument,
): Promise<ActorDocument> {
  if (flag(character, FLAG.bastionActor) !== bastion.id)
    await character.setFlag(MODULE_ID, FLAG.bastionActor, bastion.id);
  return bastion;
}

/**
 * The trusted bastion, created when there is none; only the active GM
 * may call this. A schema 1 bastion whose migration failed is never
 * replaced by a new, empty one: the next login migrates it.
 */
export function ensureBastionActor(
  character: ActorDocument,
  port: FoundryPort,
): Promise<ActorDocument> {
  const found = findBastionActor(character, port);
  if (found) return repointed(character, found);
  const legacy = findLegacyBastion(character, port);
  const version = legacy ? flag(legacy, FLAG.schemaVersion) : undefined;
  if (typeof version === "number" && version < SCHEMA_VERSION)
    return Promise.reject(
      new Error(`${legacy?.name ?? ""} waits for its migration to schema 2`),
    );
  const pending = creating.get(character.uuid);
  if (pending) return pending;
  const created = createBastionActor(character, port).finally(() => {
    creating.delete(character.uuid);
  });
  creating.set(character.uuid, created);
  return created;
}

/**
 * Follows the character's ownership, as an Observer, so a player who
 * gains or loses the character gains or loses sight of its bastion too.
 */
export async function syncOwnership(
  character: ActorDocument,
  port: FoundryPort,
): Promise<void> {
  const bastion = findBastionActor(character, port);
  if (!bastion) return;
  const removed = Object.keys(bastion.ownership).filter(
    (user) => !(user in character.ownership),
  );
  await bastion.update({
    ownership: {
      ...bastionOwnership(character),
      ...Object.fromEntries(removed.map((user) => [user, deletion()])),
    },
  });
}

function containerData(name: string, flags: object): object {
  return {
    name,
    type: "container",
    img: "icons/containers/chest/chest-reinforced-steel-brown.webp",
    system: { capacity: { count: null } },
    flags: { [MODULE_ID]: flags },
  };
}

async function ensureContainer(
  bastion: ActorDocument,
  matches: (item: ItemDocument) => boolean,
  data: object,
): Promise<ItemDocument> {
  const found = bastion.items.find((i) => i.type === "container" && matches(i));
  if (found) return found;
  const [created] = await bastion.createEmbeddedDocuments("Item", [data]);
  if (!created)
    throw new Error(`Couldn't create a container in ${bastion.name}`);
  return created;
}

/** The room's container in the bastion actor, created when missing. */
export function ensureRoomContainer(
  bastion: ActorDocument,
  facility: FacilityItem,
): Promise<ItemDocument> {
  return ensureContainer(
    bastion,
    (i) => flag(i, FLAG.facility) === facility.uuid,
    containerData(facility.name, { [FLAG.facility]: facility.uuid }),
  );
}

/** The bastion's general storage, for things that belong to no room. */
export function ensureGeneralContainer(
  bastion: ActorDocument,
  port: FoundryPort,
): Promise<ItemDocument> {
  return ensureContainer(
    bastion,
    (i) => flag(i, FLAG.general) === true,
    containerData(port.localize(`${MODULE_ID}.bastion.generalStorage`), {
      [FLAG.general]: true,
    }),
  );
}

/** Whether a character has facilities and so needs a bastion actor. */
export function hasFacilities(character: ActorDocument): boolean {
  return character.items.filter((i) => i.type === "facility").length > 0;
}
