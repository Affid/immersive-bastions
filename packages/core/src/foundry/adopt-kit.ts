import { awaitingCardData } from "./chat.ts";
import {
  acceptHeld,
  auditBastion,
  priceRoom,
  rememberAccepted,
  resetHeld,
  unlistedChange,
  waiveEarlier,
} from "./order-audit.ts";
import { roomOrderOf } from "./order-facts.ts";
import { loadCraftItem } from "./record-price.ts";
import { markOrdersTurn } from "./turn-engine.ts";

/**
 * What the adoption chunk uses of the entry's rules, handed to it rather
 * than imported (docs/PLAN.md 13, items 115 and 125): a chunk that reaches
 * modules the GM chunk also reaches makes the bundler split the entry.
 */
export const adoptKit = {
  acceptHeld,
  auditBastion,
  awaitingCardData,
  loadCraftItem,
  markOrdersTurn,
  priceRoom,
  rememberAccepted,
  resetHeld,
  roomOrderOf,
  unlistedChange,
  waiveEarlier,
};

export type AdoptKit = typeof adoptKit;
