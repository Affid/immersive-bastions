import { MODULE_ID } from "../constants.ts";
import { flag, FLAG, SCHEMA_VERSION } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, FacilityItem, ItemDocument } from "./types.ts";

/**
 * Each character with facilities gets a bastion actor: a dnd5e group
 * actor without members, owned like the character. It holds a purse (its
 * currency) and one container per room. The goods stay at the bastion
 * instead of travelling with the character.
 */
export function findBastionActor(
  character: ActorDocument,
  port: FoundryPort,
): ActorDocument | undefined {
  const id = flag(character, FLAG.bastionActor);
  if (typeof id !== "string") return undefined;
  const actor = port.getActor(id);
  return actor && flag(actor, FLAG.owner) === character.uuid
    ? actor
    : undefined;
}

/** Creates the bastion actor when missing; only the active GM may. */
export async function ensureBastionActor(
  character: ActorDocument,
  port: FoundryPort,
): Promise<ActorDocument> {
  const found = findBastionActor(character, port);
  if (found) return found;
  const actor = await port.createActor({
    name: port.localize(`${MODULE_ID}.bastion.actorName`, {
      name: character.name,
    }),
    type: "group",
    img: "systems/dnd5e/icons/svg/items/facility.svg",
    ownership: { ...character.ownership },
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
