import { MODULE_ID } from "../constants.ts";
import {
  choiceOf,
  type ChoiceKind,
  type EventChoice,
} from "../domain/event-choices.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { readEventChoices } from "./event-choices-read.ts";
import { EVENT_ANSWER_ACTION } from "./event-wiring.ts";
import { flag, FLAG } from "./flags.ts";
import type { GmAnswer } from "./gm-request.ts";
import { escapeHtml } from "./html.ts";
import type { LazyUse } from "./lazy-load.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, ChatMessageDocument } from "./types.ts";

/**
 * The buttons of an open event choice (docs/PLAN.md 8.7), on its card and
 * on the Bastion window's Overview, for the owner and the GM. Decline and
 * Inner Peace's picks ask the GM's client at once; sending defenders and
 * picking a discovery open dialogs from a chunk loaded on the first click.
 */
export type AskFn = (
  character: ActorDocument,
  choice: EventChoice,
  deps: ChoiceDeps,
) => Promise<GmAnswer | undefined>;

/** The dialogs, in the `event-ask` chunk. */
export interface EventAsk {
  readonly sendDefenders: AskFn;
  readonly pickPotion: AskFn;
  readonly pickScroll: AskFn;
}

export interface ChoiceDeps {
  readonly port: FoundryPort;
  readonly canManage: (character: ActorDocument) => boolean;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  /** Tells the user the GM's answer; true when it went through. */
  readonly tell: (answer: GmAnswer, key: string) => boolean;
  readonly onError: (error: unknown) => void;
  readonly eventAsk?: LazyUse<EventAsk>;
}

type ChoiceAction =
  "decline" | "send" | "potion" | "scroll" | "take0" | "take1";

const TITLES: Readonly<Record<ChoiceKind, string>> = {
  opportunity: "names.extraordinary-opportunity",
  aid: "names.request-for-aid",
  discovery: "names.magical-discovery",
  bribe: "names.criminal-hireling",
  peace: "peace.title",
};

/** The event a choice comes from, in words (the Overview). */
export function choiceTitle(kind: ChoiceKind, port: FoundryPort): string {
  return port.localize(`${MODULE_ID}.events.${TITLES[kind]}`);
}

const T = `${MODULE_ID}.events`;

const BUTTONS: Readonly<Record<ChoiceKind, readonly ChoiceAction[]>> = {
  opportunity: ["decline"],
  bribe: ["decline"],
  aid: ["send", "decline"],
  discovery: ["potion", "scroll", "decline"],
  peace: ["take0", "take1"],
};

const ICONS: Readonly<Record<ChoiceAction, string>> = {
  decline: "fa-xmark",
  send: "fa-shield-halved",
  potion: "fa-flask",
  scroll: "fa-scroll",
  take0: "fa-dice",
  take1: "fa-dice",
};

const DIALOGS: Readonly<Partial<Record<ChoiceAction, keyof EventAsk>>> = {
  send: "sendDefenders",
  potion: "pickPotion",
  scroll: "pickScroll",
};

function label(
  choice: EventChoice,
  action: ChoiceAction,
  port: FoundryPort,
): string {
  if (action === "take0" || action === "take1") {
    const kind = choice.events?.[action === "take0" ? 0 : 1] ?? "all-is-well";
    const event = port.localize(`${T}.names.${kind}`);
    return port.localize(`${T}.buttons.take`, { event });
  }
  const key =
    action === "decline" && choice.kind === "bribe" ? "refuse" : action;
  return port.localize(`${T}.buttons.${key}`);
}

/** The choice's buttons for this user; none for anyone else. */
export function choiceButtonsHtml(
  choice: EventChoice,
  character: ActorDocument,
  deps: Pick<ChoiceDeps, "port" | "canManage">,
): string {
  if (!deps.canManage(character)) return "";
  const items = BUTTONS[choice.kind]
    .map(
      (action) =>
        `<button type="button" data-ib-choice="${action}" data-ib-choice-id="${escapeHtml(choice.id)}"><i class="fa-solid ${ICONS[action]}" inert></i> <span>${escapeHtml(label(choice, action, deps.port))}</span></button>`,
    )
    .join("");
  return `<div class="card-buttons immersive-bastions-choice" data-ib-choice-box>${items}</div>`;
}

function press(
  button: HTMLButtonElement,
  action: ChoiceAction,
  character: ActorDocument,
  choice: EventChoice,
  deps: ChoiceDeps,
): void {
  const done = (answer: GmAnswer | undefined): void => {
    if (answer && deps.tell(answer, `${T}.outcome`))
      button.closest("[data-ib-choice-box]")?.remove();
    else button.disabled = false;
  };
  const fail = (error: unknown): void => {
    button.disabled = false;
    deps.onError(error);
  };
  const dialog = DIALOGS[action];
  if (dialog) {
    // Not disabled first: a chunk that fails to load never answers.
    deps.eventAsk?.((ask) => {
      ask[dialog](character, choice, deps).then(done, fail);
    });
    return;
  }
  button.disabled = true;
  const answer =
    action === "decline"
      ? { how: "decline" }
      : { how: "take", pick: action === "take0" ? 0 : 1 };
  const payload = {
    characterUuid: character.uuid,
    choiceId: choice.id,
    answer,
  };
  deps.askGm(EVENT_ANSWER_ACTION, payload).then(done, fail);
}

/** Wires the choice buttons inside `root`: a card, or the Overview. */
export function wireChoiceButtons(
  root: Pick<HTMLElement, "querySelectorAll">,
  character: ActorDocument,
  deps: ChoiceDeps,
): void {
  const bastion = findBastionActor(character, deps.port);
  const choices = bastion ? readEventChoices(bastion) : {};
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    "[data-ib-choice]",
  )) {
    const choice = choiceOf(choices, button.dataset.ibChoiceId ?? "");
    const action = button.dataset.ibChoice as ChoiceAction;
    if (!choice || !BUTTONS[choice.kind].includes(action)) continue;
    button.addEventListener("click", () => {
      press(button, action, character, choice, deps);
    });
  }
}

/** A card's buttons, while the choice it offers is still open. */
export function addChoiceButtons(
  container: Element | null,
  message: ChatMessageDocument,
  character: ActorDocument | undefined,
  deps: ChoiceDeps,
): void {
  const choiceId = flag(message, FLAG.choiceId);
  if (!container || !character || typeof choiceId !== "string") return;
  const bastion = findBastionActor(character, deps.port);
  const choice = bastion
    ? choiceOf(readEventChoices(bastion), choiceId)
    : undefined;
  if (!choice) return;
  container.insertAdjacentHTML(
    "beforeend",
    choiceButtonsHtml(choice, character, deps),
  );
  wireChoiceButtons(container, character, deps);
}
