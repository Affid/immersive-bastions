import { MODULE_ID } from "../constants.ts";
import type { Guild } from "../domain/guild.ts";
import { guildResult, type GuildResult } from "../domain/guild-result.ts";
import { ensureRoomContainer, findBastionActor } from "./bastion-actor.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { addGold } from "./delivery.ts";
import { recruitOf } from "./room-store.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { goldText } from "./html.ts";

/**
 * A Guildhall's finished assignment (docs/PLAN.md 8.6), on the active
 * GM's client, in the GM's services chunk. The guild comes from the order
 * record, never from the facility's flag: the Bakers' gold goes into the
 * purse, the Brewers' barrels into the room's storage, and the other four
 * guilds' results are for the GM. Each comes with a card to the owners
 * and the GMs. The caller already holds the character's queue.
 */

const T = `${MODULE_ID}.guild`;
const BARREL_IMG =
  "icons/containers/barrels/barrel-hogshead-cask-oak-brown.webp";

type Goods = Extract<GuildResult, { kind: "goods" }>;

/** The Brewers' barrels: one stack of loot in the room's container. */
async function addBarrels(
  facility: FacilityItem,
  bastion: ActorDocument,
  goods: Goods,
  deps: CircleDeps,
): Promise<void> {
  const container = await ensureRoomContainer(bastion, facility);
  await bastion.createEmbeddedDocuments("Item", [
    {
      name: deps.port.localize(`${T}.barrel`),
      type: "loot",
      img: BARREL_IMG,
      system: {
        quantity: goods.quantity,
        price: { value: goods.priceGp, denomination: "gp" },
        container: container.id,
      },
    },
  ]);
}

/** Delivers what the module can, and says what came of the assignment. */
async function deliverResult(
  guild: Guild,
  facility: FacilityItem,
  bastion: ActorDocument,
  deps: CircleDeps,
): Promise<string> {
  const result = guildResult(guild);
  const room = plainName(facility.name);
  const l = (key: string, data: Readonly<Record<string, string>>): string =>
    deps.port.localize(`${T}.${key}`, { room, ...data });
  if (result.kind === "gold") {
    await addGold(bastion, result.gp);
    return l("gold", { gold: goldText(result.gp) });
  }
  if (result.kind === "goods") {
    await addBarrels(facility, bastion, result, deps);
    return l("goods", {
      count: String(result.quantity),
      gold: goldText(result.priceGp),
    });
  }
  return l(`gm.${guild}`, {});
}

/**
 * A finished recruit of a Guildhall. Without a bastion or a guild in the
 * order record, the card says the assignment is done and the GM gives
 * its result; nothing is written.
 */
export async function guildDone(
  facility: FacilityItem,
  deps: CircleDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const bastion = findBastionActor(character, deps.port);
  const choice = recruitOf(facility, deps.port);
  const line =
    bastion && choice?.kind === "guild"
      ? await deliverResult(choice.guild, facility, bastion, deps)
      : deps.port.localize(`${T}.unknown`, {
          room: plainName(facility.name),
        });
  await deps.port.createChatMessage(
    cardData(character, facility.name, [line], deps, "guild"),
  );
}
