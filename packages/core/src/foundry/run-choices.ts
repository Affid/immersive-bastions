import { MODULE_ID } from "../constants.ts";
import {
  choicesSince,
  type ChoiceKind,
  type EventChoice,
} from "../domain/event-choices.ts";
import { findBastionActor } from "./bastion-actor.ts";
import {
  choiceTitle,
  type ChoiceDeps,
  type EventAsk,
} from "./choice-buttons.ts";
import { readEventChoices } from "./event-choices-read.ts";
import { EVENT_ANSWER_ACTION } from "./event-wiring.ts";
import { readLedger } from "./flags.ts";
import { SETTLE_ACTION } from "./gm-settle.ts";
import type { GmAnswer } from "./gm-request.ts";
import { escapeHtml } from "./html.ts";
import type { Choose } from "./run-ask.ts";
import type { ActorDocument } from "./types.ts";

/**
 * A run stops after a week that leaves an event choice (docs/PLAN.md 8.7,
 * the owner's choice 1): the GM answers each for the owner, leaves a
 * Magical Discovery to them, or stops the run, which leaves the choices
 * open until the end of the next turn. In the GM's services chunk.
 */
export interface RunChoiceDeps extends ChoiceDeps {
  /** The run's dialog with buttons: the action picked, or null. */
  readonly choose: Choose;
  readonly ask: EventAsk;
}

type RunAction =
  | "pay"
  | "decline"
  | "send"
  | "potion"
  | "scroll"
  | "take0"
  | "take1"
  | "leave"
  | "stop";

const ACTIONS: Readonly<Record<ChoiceKind, readonly RunAction[]>> = {
  opportunity: ["pay", "decline"],
  bribe: ["pay", "decline"],
  aid: ["send", "decline"],
  discovery: ["potion", "scroll", "leave", "decline"],
  peace: ["take0", "take1"],
};

/** Questions in one stop at most; past that the run stops. */
const MAX_ASKS = 50;

const M = MODULE_ID;
const T = `${M}.events`;

interface Next {
  readonly character: ActorDocument;
  readonly bastion: ActorDocument;
  readonly choice: EventChoice;
}

function label(action: RunAction, next: Next, deps: RunChoiceDeps): string {
  const { port } = deps;
  const { choice } = next;
  if (action === "pay") {
    const entry = readLedger(next.bastion)[choice.ledgerId ?? ""];
    const gold = String(entry?.amountGp ?? 0);
    return port.localize(`${M}.cards.buttons.pay`, { gold });
  }
  if (action === "take0" || action === "take1") {
    const kind = choice.events?.[action === "take0" ? 0 : 1] ?? "all-is-well";
    const event = port.localize(`${T}.names.${kind}`);
    return port.localize(`${T}.buttons.take`, { event });
  }
  const key =
    action === "decline" && choice.kind === "bribe" ? "refuse" : action;
  return port.localize(`${T}.buttons.${key}`);
}

function nextChoice(
  characters: readonly ActorDocument[],
  since: ReadonlyMap<string, number>,
  left: ReadonlySet<string>,
  deps: RunChoiceDeps,
): Next | undefined {
  for (const character of characters) {
    const bastion = findBastionActor(character, deps.port);
    if (!bastion) continue;
    const open = choicesSince(
      readEventChoices(bastion),
      since.get(character.uuid) ?? 0,
    );
    const choice = open.find((c) => !left.has(c.id));
    if (choice) return { character, bastion, choice };
  }
  return undefined;
}

function answer(
  next: Next,
  action: Exclude<RunAction, "leave" | "stop">,
  deps: RunChoiceDeps,
): Promise<GmAnswer | undefined> {
  const { character, choice } = next;
  const characterUuid = character.uuid;
  const reply = (body: object) =>
    deps.askGm(EVENT_ANSWER_ACTION, {
      characterUuid,
      choiceId: choice.id,
      answer: body,
    });
  switch (action) {
    case "pay":
      return deps.askGm(SETTLE_ACTION, {
        characterUuid,
        entryId: choice.ledgerId ?? "",
        how: "pay",
      });
    case "decline":
      return reply({ how: "decline" });
    case "take0":
    case "take1":
      return reply({ how: "take", pick: action === "take0" ? 0 : 1 });
    case "send":
      return deps.ask.sendDefenders(character, choice, deps);
    case "potion":
      return deps.ask.pickPotion(character, choice, deps);
    default:
      return deps.ask.pickScroll(character, choice, deps);
  }
}

function question(next: Next, deps: RunChoiceDeps) {
  const { port } = deps;
  const actions: readonly RunAction[] = [...ACTIONS[next.choice.kind], "stop"];
  const text = port.localize(`${T}.run.text`, {
    owner: next.character.name,
    event: choiceTitle(next.choice.kind, port),
  });
  return {
    title: port.localize(`${T}.run.title`),
    content: `<p>${escapeHtml(text)}</p>`,
    buttons: actions.map((action) => ({
      action,
      label: label(action, next, deps),
    })),
  };
}

export async function runChoices(
  characters: readonly ActorDocument[],
  since: ReadonlyMap<string, number>,
  deps: RunChoiceDeps,
): Promise<"go" | "stop"> {
  const left = new Set<string>();
  for (let asks = 0; asks < MAX_ASKS; asks += 1) {
    const next = nextChoice(characters, since, left, deps);
    if (!next) return "go";
    const { title, content, buttons } = question(next, deps);
    const action = (await deps.choose(
      title,
      content,
      buttons,
    )) as RunAction | null;
    const offered = buttons.some((b) => b.action === action);
    if (action === null || action === "stop" || !offered) return "stop";
    if (action === "leave") {
      left.add(next.choice.id);
      continue;
    }
    const reply = await answer(next, action, deps);
    const key = action === "pay" ? `${M}.cards.outcome` : `${T}.outcome`;
    if (reply) deps.tell(reply, key);
  }
  return "stop";
}
