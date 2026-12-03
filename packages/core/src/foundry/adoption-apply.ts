import { MODULE_ID } from "../constants.ts";
import {
  readAdoption,
  runningCard,
  sharedDefender,
  staffRows,
  type CardChoice,
} from "../domain/adoption.ts";
import { createEntry, transition } from "../domain/ledger.ts";
import { gardenSlots, type GardenType } from "../domain/modes.ts";
import { GARDEN } from "../domain/room-crafts.ts";
import { isRunning } from "../domain/room-order.ts";
import { orderCardsOf, type OwnsCharacter } from "./adoption-cards.ts";
import { applyOrder } from "./adoption-orders.ts";
import {
  hasSharedDefender,
  linkActor,
  placedActors,
  placedSlots,
} from "./adoption-staff.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { FLAG, readLedger } from "./flags.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { AdoptKit } from "./adopt-kit.ts";
import type { AuditDeps } from "./order-audit.ts";
import { clearHold, holdOf } from "./room-store.ts";
import {
  isFacility,
  loadedActor,
  type ActorDocument,
  type ChatMessageDocument,
} from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * The adoption wizard's decisions for one character (docs/PLAN.md 8.10),
 * on the active GM's client, in the character's queue: Gardens' types
 * first, so their held harvests can be recorded, then the held rooms,
 * the old unpaid cards and the staff to link. Each decision is checked
 * against the world as it is now and skipped when its subject changed;
 * one that fails is logged and skipped, and the others go on.
 */

export interface AdoptApplyDeps extends AuditDeps {
  readonly messages: () => readonly ChatMessageDocument[];
  /** Whether a user owns the character; cards count only from them or GMs. */
  readonly canUserManage: OwnsCharacter;
  /** The entry's rules this chunk uses, handed over (adopt-kit.ts). */
  readonly kit: AdoptKit;
}

/** A refusal, as `gm-request.ts` answers one. */
const refused = (code: string): GmAnswer => ({ ok: false, code });

export type ApplyAdoption = (
  raw: unknown,
  deps: AdoptApplyDeps,
) => Promise<GmAnswer>;

export interface AdoptCtx {
  readonly character: ActorDocument;
  readonly bastion: ActorDocument;
  readonly deps: AdoptApplyDeps;
}

/** What the wizard tells the GM afterwards. */
export interface AdoptOutcome {
  readonly done: number;
  readonly skipped: number;
}

async function attempt(
  work: () => Promise<boolean>,
  deps: AdoptApplyDeps,
): Promise<boolean> {
  try {
    return await work();
  } catch (error: unknown) {
    deps.onError(error);
    return false;
  }
}

/** Runs each decision in turn; true for each one done. */
async function each<T>(
  list: readonly T[],
  work: (item: T) => Promise<boolean>,
  deps: AdoptApplyDeps,
): Promise<boolean[]> {
  const results: boolean[] = [];
  for (const item of list) results.push(await attempt(() => work(item), deps));
  return results;
}

/** A Garden's type; a harvest held for want of one is let go to be checked. */
async function applyGarden(
  ctx: AdoptCtx,
  decision: {
    readonly facilityId: string;
    readonly types: readonly GardenType[];
  },
): Promise<boolean> {
  const facility = ctx.character.items.get(decision.facilityId);
  if (!isFacility(facility) || roomKind(facility) !== GARDEN) return false;
  if (decision.types.length > gardenSlots(facility.system.size ?? ""))
    return false;
  await facility.setFlag(MODULE_ID, FLAG.gardenTypes, [...decision.types]);
  const harvest = ctx.deps.kit.roomOrderOf(facility).order === "harvest";
  if (harvest && holdOf(ctx.bastion, facility.id))
    await clearHold(ctx.bastion, facility.id);
  return true;
}

/** An old unpaid card: let go (waived) or a debt (waiting), and linked. */
async function applyCard(
  ctx: AdoptCtx,
  decision: { readonly messageId: string; readonly choice: CardChoice },
): Promise<boolean> {
  const { character, bastion, deps } = ctx;
  const cards = orderCardsOf(character, deps.messages(), deps.canUserManage);
  const card = cards.find((c) => c.id === decision.messageId);
  if (!card || card.paid || card.linked || card.gold <= 0) return false;
  const message = deps.messages().find((m) => m.id === card.id);
  // The entry is named after the card: a retry after a failed link finds
  // it and only links the card, instead of charging again.
  if (readLedger(bastion)[card.id]) {
    await message?.setFlag(MODULE_ID, FLAG.ledgerId, card.id);
    return true;
  }
  const facility = character.items.get(card.facilityId);
  const room = isFacility(facility)
    ? ctx.deps.kit.roomOrderOf(facility)
    : undefined;
  // The running order's card is decided with its room.
  if (
    room &&
    isRunning(room) &&
    runningCard(cards, card.facilityId, room.order)?.id === card.id
  )
    return false;
  if (decision.choice === "owes" && !isFacility(facility)) return false;
  const now = deps.port.worldTime();
  const entry = createEntry({
    id: card.id,
    facilityId: card.facilityId,
    source: "order",
    order: card.order,
    amountGp: card.gold,
    status: "awaiting",
    createdAt: now,
  });
  const final =
    decision.choice === "letGo" ? transition(entry, "waived", now) : entry;
  await bastion.update({
    [`flags.${MODULE_ID}.${FLAG.ledger}.${final.id}`]: final,
  });
  await message?.setFlag(MODULE_ID, FLAG.ledgerId, final.id);
  if (decision.choice === "owes" && isFacility(facility))
    await deps.port.createChatMessage(
      deps.kit.awaitingCardData(facility, final, deps),
    );
  return true;
}

/** Links the staff asked for; the repeated defender becomes the shared one. */
async function applyLinks(
  ctx: AdoptCtx,
  uuids: readonly string[],
): Promise<boolean[]> {
  const { character, bastion, deps } = ctx;
  const slots = placedSlots(character);
  const rows = staffRows(slots, placedActors(character, slots, deps.port));
  const asked = rows.filter((r) => uuids.includes(r.uuid));
  const shared = sharedDefender(
    slots,
    asked,
    hasSharedDefender(character, bastion, deps.port),
  );
  return each(
    uuids,
    async (uuid) => {
      const row = asked.find((r) => r.uuid === uuid);
      if (!row?.canLink) return false;
      return linkActor(character, bastion, row, shared === uuid, deps.port);
    },
    deps,
  );
}

export async function applyAdoption(
  raw: unknown,
  deps: AdoptApplyDeps,
): Promise<GmAnswer> {
  const request = readAdoption(raw);
  if (!request) return refused("malformed");
  const character = loadedActor(deps.port.fromUuidSync(request.characterUuid));
  const bastion =
    character?.type === "character"
      ? findBastionActor(character, deps.port)
      : undefined;
  if (!character || !bastion) return refused("missing");
  const ctx: AdoptCtx = { character, bastion, deps };
  const gardens = await each(request.gardens, (g) => applyGarden(ctx, g), deps);
  // The Gardens' held harvests are checked again, now with a type.
  if (gardens.some(Boolean))
    await deps.kit.auditBastion(character, { ...deps, quiet: true });
  const results = [
    ...gardens,
    ...(await each(request.orders, (o) => applyOrder(ctx, o), deps)),
    ...(await each(request.cards, (c) => applyCard(ctx, c), deps)),
    ...(await applyLinks(ctx, request.link)),
  ];
  const done = results.filter(Boolean).length;
  const outcome: AdoptOutcome = { done, skipped: results.length - done };
  return { ok: true, value: outcome };
}
