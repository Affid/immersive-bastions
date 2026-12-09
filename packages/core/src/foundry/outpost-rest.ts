import { MODULE_ID } from "../constants.ts";
import { roomBenefit } from "../domain/benefits.ts";
import { hasDragonmark, outpostSlot } from "../domain/dragonmark-slot.ts";
import { DRAGONMARK_OUTPOST } from "../domain/khorvaire-rooms.ts";
import type { RestKind } from "../domain/rest-benefits.ts";
import { roomKind } from "../domain/room-kind.ts";
import { applyBenefit, type EffectTarget } from "./benefit-effects.ts";
import { FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { isFacility, itemsOf, type ActorDocument } from "./types.ts";

/**
 * The Dragonmark Outpost's extra level 2 slot on the owner's long rest
 * (docs/PLAN-KHORVAIRE-ROOMS.md 4.3), on the active GM's client, in the
 * GM's chunk, from the rest request: an effect adding 1 to the slots' max
 * in dnd5e's final phase. Given after a long rest at the bastion, with a
 * slot's worth of value; kept by the next (dnd5e refilled it); ended by
 * any other long rest, lowering the value to the new max.
 */
interface Slot {
  readonly value?: number;
  readonly max?: number;
}

type Owner = ActorDocument &
  EffectTarget & {
    readonly system: { readonly spells?: { readonly spell2?: Slot } };
    update(changes: object): Promise<unknown>;
  };

const SLOT = `room.${DRAGONMARK_OUTPOST}`;
const T = `${MODULE_ID}.dragonmark.rest`;

const heldIds = (owner: Owner): string[] =>
  [...owner.effects]
    .filter(
      (effect) =>
        (effect.getFlag(MODULE_ID, FLAG.benefit) as { slot?: unknown } | null)
          ?.slot === SLOT,
    )
    .map((effect) => effect.id);

const usableOutpost = (owner: Owner) =>
  itemsOf(owner).find(
    (item) =>
      isFacility(item) &&
      roomKind(item) === DRAGONMARK_OUTPOST &&
      item.system.building?.built !== false &&
      !item.system.disabled,
  );

/** The level 2 slots' value moved by `add`, never above their max. */
async function moveValue(owner: Owner, add: number): Promise<void> {
  const slot = owner.system.spells?.spell2;
  const value = Number(slot?.value) || 0;
  const next = Math.min(Number(slot?.max) || 0, value + add);
  if (next !== value)
    await owner.update({ "system.spells.spell2.value": next });
}

export async function outpostRest(
  character: ActorDocument,
  bastion: ActorDocument,
  kind: RestKind,
  atBastion: boolean,
  deps: { readonly port: FoundryPort },
): Promise<readonly string[]> {
  const owner = character as Owner;
  const room = usableOutpost(owner);
  const held = heldIds(owner);
  const step = outpostSlot({
    kind,
    atBastion,
    usable: room !== undefined,
    marked: hasDragonmark(itemsOf(owner)),
    held: held.length > 0,
  });
  if (step === "none") return [];
  if (step === "end") {
    await owner.deleteEmbeddedDocuments("ActiveEffect", held);
    await moveValue(owner, 0);
    return [deps.port.localize(`${T}.end`)];
  }
  if (step === "give" && room) {
    await applyBenefit(
      owner,
      roomBenefit(DRAGONMARK_OUTPOST),
      { facilityUuid: room.uuid, bastionId: bastion.id },
      deps.port.localize.bind(deps.port),
    );
    await moveValue(owner, 1);
  }
  return [deps.port.localize(`${T}.slot`)];
}
