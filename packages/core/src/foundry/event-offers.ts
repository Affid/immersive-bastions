import { MODULE_ID } from "../constants.ts";
import {
  MAX_CHOICES,
  type ChoiceKind,
  type EventChoice,
} from "../domain/event-choices.ts";
import type { EventKind } from "../domain/events.ts";
import { createEntry, type LedgerEntry } from "../domain/ledger.ts";
import { defenderSlots, specialFacilities } from "./defenders.ts";
import { readEventChoices } from "./event-choices-read.ts";
import { FLAG, readGuests } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument } from "./types.ts";
import { goldText } from "./html.ts";

/**
 * Events that wait for the owner's answer (docs/PLAN.md 8.7): each leaves
 * an open choice on the bastion actor, with the ledger entry it is paid
 * through when it costs gold, written in one update.
 */
export interface OfferDeps {
  readonly port: FoundryPort;
  /** The GM's turn count for the bastion; a choice lapses a turn after. */
  readonly turnOf?: (bastion: ActorDocument) => number;
}

/** What an event's card shows and offers. */
export interface Applied {
  readonly lines: readonly string[];
  /** A ledger entry the card offers to pay (a bribe, an opportunity). */
  readonly ledgerId?: string;
  /** The open choice the card's buttons answer. */
  readonly choiceId?: string;
}

const T = `${MODULE_ID}.events`;
const OPPORTUNITY_GP = 500;

type ChoiceExtra = Partial<
  Pick<EventChoice, "ledgerId" | "facilityId" | "defenders" | "event">
> & {
  readonly events?: readonly [EventKind, EventKind];
};

/**
 * Writes an open choice, and its entry and other keys, in one update.
 * Undefined when the bastion has as many open as it may.
 */
export async function writeChoice(
  bastion: ActorDocument,
  kind: ChoiceKind,
  deps: OfferDeps,
  extra: ChoiceExtra = {},
  keys: Readonly<Record<string, unknown>> = {},
): Promise<string | undefined> {
  const choice: EventChoice = {
    id: deps.port.randomId(),
    kind,
    turn: deps.turnOf?.(bastion) ?? 0,
    ...extra,
  };
  if (Object.keys(readEventChoices(bastion)).length >= MAX_CHOICES)
    return undefined;
  await bastion.update({
    ...keys,
    [choiceKey(choice.id)]: choice,
  });
  return choice.id;
}

/** A choice's key in a bastion actor update. */
export const choiceKey = (id: string): string =>
  `flags.${MODULE_ID}.${FLAG.eventChoices}.${id}`;

const entryKey = (entry: LedgerEntry): string =>
  `flags.${MODULE_ID}.${FLAG.ledger}.${entry.id}`;

const full = (kind: EventKind, port: FoundryPort): Applied => ({
  lines: [
    port.localize(`${T}.notes.${kind}`),
    port.localize(`${T}.choices.full`),
  ],
});

function awaitingEntry(
  source: "event" | "bribe",
  facilityId: string,
  amountGp: number,
  port: FoundryPort,
): LedgerEntry {
  return createEntry({
    id: port.randomId(),
    facilityId,
    source,
    amountGp,
    status: "awaiting",
    createdAt: port.worldTime(),
  });
}

/** Extraordinary Opportunity: 500 gp to pay, then another event. */
async function opportunity(
  bastion: ActorDocument,
  deps: OfferDeps,
): Promise<Applied> {
  const entry = awaitingEntry("event", "", OPPORTUNITY_GP, deps.port);
  const choiceId = await writeChoice(
    bastion,
    "opportunity",
    deps,
    { ledgerId: entry.id },
    { [entryKey(entry)]: entry },
  );
  if (!choiceId) return full("extraordinary-opportunity", deps.port);
  const line = deps.port.localize(`${T}.opportunity.offer`, {
    gold: goldText(OPPORTUNITY_GP),
  });
  return { lines: [line], ledgerId: entry.id, choiceId };
}

async function discovery(
  bastion: ActorDocument,
  deps: OfferDeps,
): Promise<Applied> {
  const choiceId = await writeChoice(bastion, "discovery", deps);
  if (!choiceId) return full("magical-discovery", deps.port);
  return { lines: [deps.port.localize(`${T}.discovery.offer`)], choiceId };
}

/** Request for Aid: a choice only when there is someone to send. */
async function aid(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: OfferDeps,
): Promise<Applied> {
  const count =
    defenderSlots(specialFacilities(character), deps.port).length +
    readGuests(bastion).mercenaries;
  if (count === 0) return { lines: [deps.port.localize(`${T}.aid.none`)] };
  const choiceId = await writeChoice(bastion, "aid", deps, {
    defenders: count,
  });
  if (!choiceId) return full("request-for-aid", deps.port);
  const line = deps.port.localize(`${T}.aid.offer`, { count: String(count) });
  return { lines: [line], choiceId };
}

/** A bribe the owner may pay, on a random room that has hirelings. */
async function criminalHireling(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: OfferDeps,
): Promise<Applied> {
  const staffed = specialFacilities(character).filter(
    (f) => (f.system.hirelings?.value.length ?? 0) > 0,
  );
  const facility = staffed[deps.port.randomIndex(staffed.length)];
  if (!facility) return { lines: [deps.port.localize(`${T}.criminal.none`)] };
  const bribe = (await deps.port.roll("1d6 * 100")).total;
  const entry = awaitingEntry("bribe", facility.id, bribe, deps.port);
  const choiceId = await writeChoice(
    bastion,
    "bribe",
    deps,
    { ledgerId: entry.id, facilityId: facility.id },
    { [entryKey(entry)]: entry },
  );
  const line = deps.port.localize(`${T}.criminal.bribe`, {
    facility: facility.name,
    gold: goldText(bribe),
  });
  if (!choiceId) return full("criminal-hireling", deps.port);
  return { lines: [line], ledgerId: entry.id, choiceId };
}

/** The events that wait for an answer; undefined for any other. */
export function offerFor(
  kind: EventKind,
  character: ActorDocument,
  bastion: ActorDocument,
  deps: OfferDeps,
): Promise<Applied> | undefined {
  switch (kind) {
    case "extraordinary-opportunity":
      return opportunity(bastion, deps);
    case "magical-discovery":
      return discovery(bastion, deps);
    case "request-for-aid":
      return aid(character, bastion, deps);
    case "criminal-hireling":
      return criminalHireling(character, bastion, deps);
    default:
      return undefined;
  }
}
