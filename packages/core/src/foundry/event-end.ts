import { MODULE_ID } from "../constants.ts";
import type { EventChoice } from "../domain/event-choices.ts";
import type { EventKind } from "../domain/events.ts";
import { isOpen, transition } from "../domain/ledger.ts";
import { applyRolledEvent, type EventDeps } from "./bastion-events.ts";
import { deletion } from "./deletion.ts";
import { eventCardData } from "./event-card.ts";
import { FLAG, readLedger } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * How an open event choice ends without being taken (docs/PLAN.md 8.7):
 * at its deadline ("lapse") or declined. An opportunity's or a bribe's
 * entry is declined; a bribe's hireling is arrested, and a room left with
 * no hireling is shut for the next turn; Inner Peace takes its first roll.
 */
export type EndHow = "lapse" | "decline";

export interface ChoiceEnd {
  /** The choice's removal and its entry's change, for one update. */
  readonly keys: Readonly<Record<string, unknown>>;
  readonly line?: string;
  /** A room whose only hireling was arrested. */
  readonly shut?: FacilityItem;
  /** Inner Peace's event that happens, or a held event's. */
  readonly apply?: EventKind;
  /** The event applies as it is, not held again (a held event's lapse). */
  readonly confirmed?: true;
}

const T = `${MODULE_ID}.events`;
const M = `flags.${MODULE_ID}`;

/** The room a bribe's hireling worked in, when it had no other. */
function arrested(
  character: ActorDocument,
  choice: EventChoice,
): FacilityItem | undefined {
  const facility = character.items.get(choice.facilityId ?? "");
  if (!isFacility(facility)) return undefined;
  return (facility.system.hirelings?.value.length ?? 0) <= 1
    ? facility
    : undefined;
}

function endPaid(
  choice: EventChoice,
  how: EndHow,
  character: ActorDocument,
  bastion: ActorDocument,
  port: FoundryPort,
): ChoiceEnd {
  const gone = { [`${M}.${FLAG.eventChoices}.${choice.id}`]: deletion() };
  const entry = readLedger(bastion)[choice.ledgerId ?? ""];
  if (!entry || !isOpen(entry)) return { keys: gone };
  const keys = {
    ...gone,
    [`${M}.${FLAG.ledger}.${entry.id}`]: transition(
      entry,
      "declined",
      port.worldTime(),
    ),
  };
  if (choice.kind === "opportunity")
    return { keys, line: port.localize(`${T}.${how}.opportunity`) };
  const shut = arrested(character, choice);
  const room = character.items.get(choice.facilityId ?? "")?.name ?? "";
  const key = shut ? "bribeShut" : "bribe";
  return {
    keys,
    line: port.localize(`${T}.${how}.${key}`, { facility: room }),
    ...(shut ? { shut } : {}),
  };
}

/** A held event nobody applied or dismissed: it happens at its deadline. */
function endHeld(choice: EventChoice, port: FoundryPort): ChoiceEnd {
  const keys = { [`${M}.${FLAG.eventChoices}.${choice.id}`]: deletion() };
  const kind = choice.event ?? "all-is-well";
  const event = port.localize(`${T}.names.${kind}`);
  return {
    keys,
    line: port.localize(`${T}.lapse.held`, { event }),
    apply: kind,
    confirmed: true,
  };
}

/** What ending one choice changes, without changing anything yet. */
export function endChoice(
  choice: EventChoice,
  how: EndHow,
  character: ActorDocument,
  bastion: ActorDocument,
  port: FoundryPort,
): ChoiceEnd {
  if (choice.kind === "opportunity" || choice.kind === "bribe")
    return endPaid(choice, how, character, bastion, port);
  if (choice.kind === "held") return endHeld(choice, port);
  const keys = { [`${M}.${FLAG.eventChoices}.${choice.id}`]: deletion() };
  if (choice.kind !== "peace")
    return { keys, line: port.localize(`${T}.${how}.${choice.kind}`) };
  const first = choice.events?.[0] ?? "all-is-well";
  const event = port.localize(`${T}.names.${first}`);
  return {
    keys,
    line: port.localize(`${T}.${how}.peace`, { event }),
    apply: first,
  };
}

/**
 * Writes the ends in one update, shuts the rooms, posts one card with
 * their lines, then applies Inner Peace's events (each with its card).
 */
export async function applyEnds(
  character: ActorDocument,
  bastion: ActorDocument,
  ends: readonly ChoiceEnd[],
  deps: EventDeps,
  how: EndHow,
): Promise<void> {
  const keys: Record<string, unknown> = Object.fromEntries(
    ends.flatMap((e) => Object.entries(e.keys)),
  );
  await bastion.update(keys);
  for (const { shut } of ends)
    if (shut) await shut.update({ "system.disabled": true });
  const lines = ends.flatMap((e) => (e.line ? [e.line] : []));
  if (lines.length > 0)
    await deps.port.createChatMessage(
      eventCardData(character, deps.port.localize(`${T}.${how}.title`), lines, {
        [FLAG.card]: "lapse",
      }),
    );
  for (const { apply, confirmed } of ends)
    if (apply)
      await applyRolledEvent(apply, character, bastion, deps, confirmed);
}
