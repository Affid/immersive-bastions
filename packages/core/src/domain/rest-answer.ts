import { isActorUuid, readGiftAnswer, type GiftAnswer } from "./gifts.ts";
import type { RestKind } from "./rest-benefits.ts";
import { SACRISTY_MAX_LEVEL } from "./spell-slots.ts";
import { readTheaterAnswer, type TheaterAnswer } from "./theater.ts";

/**
 * The request `restAction` (docs/PLAN.md 8.6, M6 part 3), as sent to the
 * active GM's client: a character finished a rest (with the dialog's box
 * and the Sacristy's pick, null without a dialog), or the owner answered
 * the Observatory's or the Theater's choice. Checked again on the GM's
 * client against the character, its bastion and its rooms. A rest names
 * the items the Artificer's Forge gave one more charge, for its card.
 */
export type RestAction =
  | {
      readonly characterUuid: string;
      readonly action: "rest";
      readonly kind: RestKind;
      readonly atBastion: boolean | null;
      readonly slot: number | null;
      /** Items the Artificer's Forge gave one more charge (their ids). */
      readonly charged?: readonly string[];
    }
  | (GiftAnswer & { readonly action: "gift" })
  | (TheaterAnswer & { readonly action: "theater" });

const isSlot = (value: unknown): value is number =>
  Number.isSafeInteger(value) &&
  (value as number) >= 1 &&
  (value as number) <= SACRISTY_MAX_LEVEL;

const ID = /^[A-Za-z0-9]{1,64}$/;
/** More items charged in one rest than this is a forged request. */
const MAX_CHARGED = 100;

const isCharged = (value: unknown): value is readonly string[] =>
  Array.isArray(value) &&
  value.length <= MAX_CHARGED &&
  value.every((id) => typeof id === "string" && ID.test(id));

function readRest(
  p: Readonly<Record<string, unknown>>,
): RestAction | undefined {
  const { characterUuid, kind, atBastion, slot, charged } = p;
  if (!isActorUuid(characterUuid)) return undefined;
  if (kind !== "short" && kind !== "long") return undefined;
  if (atBastion !== null && typeof atBastion !== "boolean") return undefined;
  if (slot !== null && !isSlot(slot)) return undefined;
  if (charged !== undefined && !isCharged(charged)) return undefined;
  const rest = {
    characterUuid,
    action: "rest",
    kind,
    atBastion,
    slot,
  } as const;
  return charged === undefined ? rest : { ...rest, charged: [...charged] };
}

export function readRestAction(raw: unknown): RestAction | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const p = raw as Readonly<Record<string, unknown>>;
  if (p.action === "rest") return readRest(p);
  if (p.action === "gift") {
    const answer = readGiftAnswer(p);
    return answer ? { ...answer, action: "gift" } : undefined;
  }
  if (p.action === "theater") {
    const answer = readTheaterAnswer(p);
    return answer ? { ...answer, action: "theater" } : undefined;
  }
  return undefined;
}
