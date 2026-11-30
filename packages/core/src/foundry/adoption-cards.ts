import { MAX_CARD_GOLD, type OrderCard } from "../domain/adoption.ts";
import { flag, FLAG } from "./flags.ts";
import type { ActorDocument, ChatMessageDocument } from "./types.ts";

/**
 * dnd5e's order cards of one character, as the adoption wizard reads
 * them (docs/PLAN.md 8.10). Players author their cards, so every field
 * is checked: a card counts only when a GM or one of the character's
 * owners wrote it, and only as a hint for the GM's defaults.
 */

/** Whether a user may manage the character (its owner, or a GM). */
export type OwnsCharacter = (
  userId: string,
  character: ActorDocument,
) => boolean;

interface CardSystem {
  readonly item?: { readonly id?: unknown } | null;
  readonly order?: unknown;
  readonly costs?: { readonly gold?: unknown; readonly paid?: unknown } | null;
}

const wholeGold = (value: unknown): number =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : 0;

/** The author may speak for the character: a GM, or one of its owners. */
function writtenFor(
  message: ChatMessageDocument,
  character: ActorDocument,
  owns: OwnsCharacter,
): boolean {
  const author = message.author;
  if (author?.isGM === true) return true;
  return typeof author?.id === "string" && owns(author.id, character);
}

/** The card, or undefined for any other message or another character's. */
export function readOrderCard(
  message: ChatMessageDocument,
  character: ActorDocument,
  owns: OwnsCharacter,
): OrderCard | undefined {
  if (message.type !== "bastionOrder") return undefined;
  if (message.speaker.actor !== character.id) return undefined;
  if (!writtenFor(message, character, owns)) return undefined;
  const system = message.system as CardSystem | null;
  if (wholeGold(system?.costs?.gold) > MAX_CARD_GOLD) return undefined;
  const facilityId = system?.item?.id;
  const order = system?.order;
  if (typeof facilityId !== "string" || typeof order !== "string")
    return undefined;
  const timestamp = (message as { readonly timestamp?: unknown }).timestamp;
  return {
    id: message.id,
    facilityId,
    order,
    gold: wholeGold(system?.costs?.gold),
    paid: system?.costs?.paid === true,
    timestamp: typeof timestamp === "number" ? timestamp : 0,
    linked: typeof flag(message, FLAG.ledgerId) === "string",
  };
}

/** Every order card of the character in the chat log. */
export function orderCardsOf(
  character: ActorDocument,
  messages: readonly ChatMessageDocument[],
  owns: OwnsCharacter,
): readonly OrderCard[] {
  return messages.flatMap((m) => {
    const card = readOrderCard(m, character, owns);
    return card ? [card] : [];
  });
}
