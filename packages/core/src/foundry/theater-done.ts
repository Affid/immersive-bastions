import { MODULE_ID } from "../constants.ts";
import {
  choiceOf,
  dueChoices,
  type RoomChoice,
} from "../domain/room-choices.ts";
import {
  dieHolders,
  MAX_THEATER,
  performanceWins,
  readTheaterChoices,
  theaterDie,
  type TheaterAnswer,
} from "../domain/theater.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import { isPlayerCharacter } from "./party.ts";
import { giveTheaterDie } from "./rest-items.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";

/**
 * The Theater's Empower, a Theatrical Event (docs/PLAN.md 8.6, M6 part
 * 3), on the active GM's client, in the GM's chunk: when its 14 days of
 * rehearsal end, a choice for the owner (or a GM) to name the
 * contributors and how many of their checks succeeded; more successes
 * than failures give the owner and each contributor a Theater die.
 * Unanswered, the choice lapses at the next turn's end.
 */
export interface TheaterDeps extends CircleDeps {
  readonly turnOf: (bastion: ActorDocument) => number;
}

const T = `${MODULE_ID}.rests.theater.card`;
const key = (id: string): string => `flags.${MODULE_ID}.${FLAG.theater}.${id}`;

export async function theaterDone(
  facility: FacilityItem,
  deps: TheaterDeps,
): Promise<void> {
  const character = facility.parent;
  const bastion = character && findBastionActor(character, deps.port);
  if (!character || !bastion) return;
  const room = plainName(facility.name);
  const waiting = readTheaterChoices(flag(bastion, FLAG.theater));
  const full = Object.keys(waiting).length >= MAX_THEATER;
  const choice: RoomChoice = {
    id: deps.port.randomId(),
    facilityId: facility.id,
    room,
    turn: deps.turnOf(bastion),
  };
  if (!full) await bastion.update({ [key(choice.id)]: choice });
  await deps.port.createChatMessage(
    cardData(
      character,
      facility.name,
      [deps.port.localize(`${T}.${full ? "full" : "done"}`, { room })],
      deps,
      "theater",
      full ? {} : { [FLAG.theaterId]: choice.id },
    ),
  );
}

/** The owner, a player character, or for a GM any character. */
function holderOf(
  uuid: string,
  owned: Owned,
  caller: Caller,
  deps: CircleDeps,
): ActorDocument | undefined {
  if (uuid === owned.character.uuid) return owned.character;
  const actor = deps.port.fromUuidSync(uuid) as ActorDocument | undefined;
  if (actor?.type !== "character") return undefined;
  return caller.isGM || isPlayerCharacter(actor, deps.port) ? actor : undefined;
}

export async function answerTheater(
  owned: Owned,
  answer: TheaterAnswer,
  caller: Caller,
  deps: CircleDeps,
): Promise<GmAnswer> {
  const theater = readTheaterChoices(flag(owned.bastion, FLAG.theater));
  const choice = choiceOf(theater, answer.choiceId);
  if (!choice) return refused("gone");
  const holders = dieHolders(owned.character.uuid, answer.contributors).map(
    (uuid) => holderOf(uuid, owned, caller, deps),
  );
  if (holders.some((h) => h === undefined)) return refused("missing");
  await owned.bastion.update({ [key(choice.id)]: deletion() });
  const won = performanceWins(answer.contributors.length, answer.successes);
  const faces = theaterDie(Number(owned.character.system.details?.level));
  if (won)
    try {
      for (const holder of holders)
        if (holder) await giveTheaterDie(holder, faces, deps.port);
    } catch (error: unknown) {
      // A retry replaces the dice already given, so none is doubled.
      await owned.bastion.update({ [key(choice.id)]: choice });
      throw error;
    }
  const data = {
    room: choice.room,
    successes: String(answer.successes),
    count: String(answer.contributors.length),
    faces: String(faces),
  };
  await deps.port.createChatMessage(
    cardData(
      owned.character,
      choice.room,
      [deps.port.localize(`${T}.${won ? "applause" : "flop"}`, data)],
      deps,
      "theater",
    ),
  );
  return { ok: true, value: "performed" };
}

/** At a turn's end: choices of an earlier turn lapse; nobody gets a die. */
export async function closeDueTheater(
  character: ActorDocument,
  deps: TheaterDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  const due = dueChoices(
    readTheaterChoices(flag(bastion, FLAG.theater)),
    deps.turnOf(bastion),
  );
  if (due.length === 0) return;
  await bastion.update(
    Object.fromEntries(due.map((c) => [key(c.id), deletion()])),
  );
  const lines = due.map((c) =>
    deps.port.localize(`${T}.lapsed`, { room: c.room }),
  );
  await deps.port.createChatMessage(
    cardData(character, character.name, lines, deps, "theater"),
  );
}
