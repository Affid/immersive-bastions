import { isActorUuid, readGiftAnswer, type GiftAnswer } from "./gifts.ts";
import type { RestKind } from "./rest-benefits.ts";
import { SACRISTY_MAX_LEVEL } from "./spell-slots.ts";
import { readTheaterAnswer, type TheaterAnswer } from "./theater.ts";

/**
 * The request `restAction` (docs/PLAN.md 8.6, M6 part 3), as sent to the
 * active GM's client: a character finished a rest (with the dialog's box
 * and the Sacristy's pick, null without a dialog), or the owner answered
 * the Observatory's or the Theater's choice. Checked again on the GM's
 * client against the character, its bastion and its rooms.
 */
export type RestAction =
  | {
      readonly characterUuid: string;
      readonly action: "rest";
      readonly kind: RestKind;
      readonly atBastion: boolean | null;
      readonly slot: number | null;
    }
  | (GiftAnswer & { readonly action: "gift" })
  | (TheaterAnswer & { readonly action: "theater" });

const isSlot = (value: unknown): value is number =>
  Number.isSafeInteger(value) &&
  (value as number) >= 1 &&
  (value as number) <= SACRISTY_MAX_LEVEL;

function readRest(
  p: Readonly<Record<string, unknown>>,
): RestAction | undefined {
  const { characterUuid, kind, atBastion, slot } = p;
  if (!isActorUuid(characterUuid)) return undefined;
  if (kind !== "short" && kind !== "long") return undefined;
  if (atBastion !== null && typeof atBastion !== "boolean") return undefined;
  if (slot !== null && !isSlot(slot)) return undefined;
  return { characterUuid, action: "rest", kind, atBastion, slot };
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
