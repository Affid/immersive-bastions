import { MODULE_ID } from "../constants.ts";
import type { ChoiceAnswer } from "../domain/choice-answer.ts";
import { isDiscoveryPotion, isScrollSpell } from "../domain/discovery.ts";
import type { EventChoice } from "../domain/event-choices.ts";
import { ensureGeneralContainer } from "./bastion-actor.ts";
import { readCompendiumItem, type PickDeps } from "./compendium-pick.ts";
import { deletion } from "./deletion.ts";
import { deliverItem } from "./delivery.ts";
import { eventCardData } from "./event-card.ts";
import { choiceKey } from "./event-offers.ts";
import { FLAG } from "./flags.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";

/**
 * Magical Discovery (docs/PLAN.md 8.7): an Uncommon potion, or a scroll
 * dnd5e makes from a spell of level 2 or 3, into the bastion's general
 * storage. Both are compendium items the owner sees but can't change.
 */

/** dnd5e's scroll maker: a scroll's item data from a spell, or undefined. */
export type ScrollMaker = (spell: object) => Promise<object | undefined>;

export interface DiscoveryDeps extends PickDeps {
  readonly makeScroll: ScrollMaker;
}

type Pick = Extract<ChoiceAnswer, { how: "potion" | "scroll" }>;

type Refusal = "not-potion" | "not-scroll" | "no-scroll" | "source";

interface Found {
  readonly name: string;
  /** A compendium item to copy, stacking with earlier copies. */
  readonly uuid?: string;
  /** Item data made here (a scroll). */
  readonly data?: Readonly<Record<string, unknown>>;
}

const T = `${MODULE_ID}.events`;

async function readPotion(
  uuid: string,
  caller: Caller,
  deps: DiscoveryDeps,
): Promise<Found | Refusal> {
  const item = await readCompendiumItem(uuid, "consumable", caller, deps);
  if (item === "source") return item;
  if (item === "wrong-type" || !isDiscoveryPotion(item)) return "not-potion";
  return { name: item.name, uuid: item.uuid };
}

async function makeScroll(
  uuid: string,
  caller: Caller,
  deps: DiscoveryDeps,
): Promise<Found | Refusal> {
  const spell = await readCompendiumItem(uuid, "spell", caller, deps);
  if (spell === "source") return spell;
  if (spell === "wrong-type" || !isScrollSpell(spell)) return "not-scroll";
  const data = (await deps.makeScroll(spell)) as
    Record<string, unknown> | undefined;
  if (!data) return "no-scroll";
  const name = typeof data.name === "string" ? data.name : spell.name;
  return { name, data };
}

async function store(owned: Owned, found: Found, deps: PickDeps) {
  const { bastion } = owned;
  const general = await ensureGeneralContainer(bastion, deps.port);
  if (found.uuid) {
    const where = { actor: bastion, containerId: general.id };
    await deliverItem({ uuid: found.uuid, quantity: 1 }, where, deps.port);
    return;
  }
  const data = Object.fromEntries(
    Object.entries(found.data ?? {}).filter(([key]) => key !== "_id"),
  );
  const system = (data.system ?? {}) as Record<string, unknown>;
  await bastion.createEmbeddedDocuments("Item", [
    { ...data, system: { ...system, container: general.id } },
  ]);
}

export async function giveDiscovery(
  owned: Owned,
  choice: EventChoice,
  answer: Pick,
  caller: Caller,
  deps: DiscoveryDeps,
): Promise<"found" | Refusal> {
  const found =
    answer.how === "potion"
      ? await readPotion(answer.itemUuid, caller, deps)
      : await makeScroll(answer.spellUuid, caller, deps);
  if (typeof found === "string") return found;
  // The item first: if storing fails, the choice is still open to retry.
  await store(owned, found, deps);
  await owned.bastion.update({ [choiceKey(choice.id)]: deletion() });
  const line = deps.port.localize(`${T}.discovery.found`, {
    item: found.name,
  });
  const title = deps.port.localize(`${T}.names.magical-discovery`);
  await deps.port.createChatMessage(
    eventCardData(owned.character, title, [line], { [FLAG.card]: "event" }),
  );
  return "found";
}
