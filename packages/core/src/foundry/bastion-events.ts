import { MODULE_ID } from "../constants.ts";
import { createEntry } from "../domain/ledger.ts";
import type { EventKind } from "../domain/events.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { specialFacilities } from "./defenders.ts";
import { plainEventLines, type ApplyDeps } from "./event-apply.ts";
import { drawEvent, type DrawDeps } from "./event-draw.ts";
import { FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { ActorDocument } from "./types.ts";

export interface EventDeps extends DrawDeps, ApplyDeps {
  /** After an attack's card: visiting casters leave (docs/PLAN.md 8.6). */
  readonly onAttack?: (
    character: ActorDocument,
    bastion: ActorDocument,
  ) => Promise<void>;
}

const T = `${MODULE_ID}.events`;

interface Applied {
  readonly lines: readonly string[];
  /** A ledger entry the event card offers to pay (a bribe). */
  readonly ledgerId?: string;
}

/** A bribe the owner may pay, as a ledger entry the event card offers. */
async function criminalHireling(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: EventDeps,
): Promise<Applied> {
  const facilities = specialFacilities(character);
  const facility = facilities[deps.port.randomIndex(facilities.length)];
  if (!facility) return { lines: [deps.port.localize(`${T}.criminal.none`)] };
  const bribe = (await deps.port.roll("1d6 * 100")).total;
  const entry = createEntry({
    id: deps.port.randomId(),
    facilityId: facility.id,
    source: "bribe",
    amountGp: bribe,
    status: "awaiting",
    createdAt: deps.port.worldTime(),
  });
  await bastion.setFlag(MODULE_ID, `${FLAG.ledger}.${entry.id}`, entry);
  return {
    lines: [
      deps.port.localize(`${T}.criminal.bribe`, {
        facility: facility.name,
        gold: String(bribe),
      }),
    ],
    ledgerId: entry.id,
  };
}

function applyEvent(
  kind: EventKind,
  character: ActorDocument,
  bastion: ActorDocument,
  deps: EventDeps,
): Promise<Applied> {
  if (kind === "criminal-hireling")
    return criminalHireling(character, bastion, deps);
  return plainEventLines(kind, character, bastion, deps).then((lines) => ({
    lines,
  }));
}

function eventCardData(
  character: ActorDocument,
  kind: EventKind,
  applied: Applied,
  deps: EventDeps,
): object {
  const title = deps.port.localize(`${T}.names.${kind}`);
  const body = applied.lines
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
  return {
    speaker: { actor: character.id, alias: character.name },
    content: `<div class="immersive-bastions-card"><h3>${escapeHtml(title)}</h3>${body}</div>`,
    flags: {
      [MODULE_ID]: {
        [FLAG.card]: "event",
        event: kind,
        actorUuid: character.uuid,
        ...(applied.ledgerId ? { [FLAG.ledgerId]: applied.ledgerId } : {}),
      },
    },
  };
}

/**
 * Rolls the character's Bastion Events and applies what the module can:
 * attacks, lost hirelings, gold from visitors, refugees and guests,
 * treasure, a criminal hireling's bribe. Events that need the owner's
 * choice get a note. Runs on the active GM's client.
 */
export async function rollBastionEvent(
  character: ActorDocument,
  deps: EventDeps,
): Promise<EventKind | undefined> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return undefined;
  const kind = await drawEvent(deps);
  const applied = await applyEvent(kind, character, bastion, deps);
  await deps.port.createChatMessage(
    eventCardData(character, kind, applied, deps),
  );
  if (kind === "attack") await deps.onAttack?.(character, bastion);
  return kind;
}
