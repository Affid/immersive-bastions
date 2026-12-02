import { MODULE_ID } from "../constants.ts";
import {
  answerFits,
  readAnswer,
  type ChoiceAnswer,
} from "../domain/choice-answer.ts";
import {
  choiceOf,
  gmAnswers,
  type EventChoice,
} from "../domain/event-choices.ts";
import { absentRefusal, type Presence } from "../domain/turn-mode.ts";
import { sendAid } from "./aid-send.ts";
import { applyRolledEvent } from "./bastion-events.ts";
import type { PickDeps } from "./compendium-pick.ts";
import { deletion } from "./deletion.ts";
import { giveDiscovery, type ScrollMaker } from "./discovery-give.ts";
import { readEventChoices } from "./event-choices-read.ts";
import type { CloseDeps } from "./event-close.ts";
import { applyEnds, endChoice } from "./event-end.ts";
import { dismissHeld } from "./event-held.ts";
import { choiceKey } from "./event-offers.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The owner's answer to an open event choice (docs/PLAN.md 8.7), on the
 * active GM's client, in the GM's services chunk, inside the character's
 * queue: who asks was checked before. An owner who is away and out of
 * touch, or out of commission, can't answer; a GM answers for them.
 */
export interface AnswerDeps extends CloseDeps, PickDeps {
  readonly presence: (bastion: ActorDocument) => Presence;
  readonly makeScroll: ScrollMaker;
}

export type AnswerOutcome =
  | "declined"
  | "dismissed"
  | "applied"
  | "chosen"
  | "sent"
  | "found"
  | "gone"
  | "wrong-answer"
  | "away"
  | "out-of-commission"
  | "changed"
  | "not-potion"
  | "not-scroll"
  | "no-scroll"
  | "source";

interface AnswerRequest {
  readonly choiceId: string;
  readonly answer: ChoiceAnswer;
}

const ID = /^[A-Za-z0-9]{1,64}$/;

const said = (value: AnswerOutcome): GmAnswer => ({ ok: true, value });

function readRequest(raw: unknown): AnswerRequest | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { choiceId, answer } = raw as Record<string, unknown>;
  const read = readAnswer(answer);
  return typeof choiceId === "string" && ID.test(choiceId) && read
    ? { choiceId, answer: read }
    : undefined;
}

/** Inner Peace: the picked event happens as if rolled. */
async function take(
  owned: Owned,
  choice: EventChoice,
  pick: 0 | 1,
  deps: AnswerDeps,
): Promise<AnswerOutcome> {
  const kind = choice.events?.[pick];
  if (!kind) return "gone";
  await owned.bastion.update({ [choiceKey(choice.id)]: deletion() });
  await applyRolledEvent(kind, owned.character, owned.bastion, deps);
  return "chosen";
}

/**
 * A GM's Apply on a held event: the choice ends first, so a retried Apply
 * finds it gone, then the event applies as confirmed. If that fails part
 * way, the GM is told to finish it by hand rather than apply it twice.
 */
async function applyHeld(
  owned: Owned,
  choice: EventChoice,
  deps: AnswerDeps,
): Promise<AnswerOutcome> {
  const kind = choice.event;
  if (!kind) return "gone";
  await owned.bastion.update({ [choiceKey(choice.id)]: deletion() });
  try {
    await applyRolledEvent(
      kind,
      owned.character,
      owned.bastion,
      deps,
      true,
      choice.turn,
    );
  } catch (error: unknown) {
    const event = deps.port.localize(`${MODULE_ID}.events.names.${kind}`);
    deps.port.notify(
      "error",
      deps.port.localize(`${MODULE_ID}.events.held.applyFailed`, { event }),
    );
    throw error;
  }
  return "applied";
}

async function decline(
  owned: Owned,
  choice: EventChoice,
  deps: AnswerDeps,
): Promise<AnswerOutcome> {
  const { character, bastion } = owned;
  if (choice.kind === "held") {
    await dismissHeld(character, bastion, choice, deps);
    return "dismissed";
  }
  const end = endChoice(choice, "decline", character, bastion, deps.port);
  await applyEnds(character, bastion, [end], deps, "decline");
  return "declined";
}

function run(
  owned: Owned,
  choice: EventChoice,
  answer: ChoiceAnswer,
  caller: Caller,
  deps: AnswerDeps,
): Promise<AnswerOutcome> {
  switch (answer.how) {
    case "decline":
      return decline(owned, choice, deps);
    case "take":
      return take(owned, choice, answer.pick, deps);
    case "apply":
      return applyHeld(owned, choice, deps);
    case "send":
      return sendAid(owned, choice, answer, deps);
    default:
      return giveDiscovery(owned, choice, answer, caller, deps);
  }
}

export async function answerChoice(
  owned: Owned,
  raw: unknown,
  caller: Caller,
  deps: AnswerDeps,
): Promise<GmAnswer> {
  const request = readRequest(raw);
  if (!request) return refused("malformed");
  if (!caller.isGM) {
    const absent = absentRefusal(deps.presence(owned.bastion));
    if (absent) return said(absent);
  }
  const choice = choiceOf(readEventChoices(owned.bastion), request.choiceId);
  if (!choice) return said("gone");
  if (!caller.isGM && gmAnswers(choice.kind)) return refused("forbidden");
  if (!answerFits(choice.kind, request.answer.how)) return said("wrong-answer");
  return said(await run(owned, choice, request.answer, caller, deps));
}
