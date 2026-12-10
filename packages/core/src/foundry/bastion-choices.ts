import { MODULE_ID } from "../constants.ts";
import { tellOutcome } from "./chat.ts";
import {
  choiceButtonsHtml,
  choiceTitle,
  mayAnswer,
  wireChoiceButtons,
  type ChoiceDeps,
} from "./choice-buttons.ts";
import { readEventChoices } from "./event-choices-read.ts";
import { FLAG } from "./flags.ts";
import { guideLinkHtml } from "./guide-link.ts";
import { escapeHtml } from "./html.ts";
import type { OutcomeAsk } from "./research-ask.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The Overview's events waiting for an answer, with the same buttons as
 * their cards (docs/PLAN.md 8.7, 8.9), and Inner Peace while it waits for
 * the next event.
 */
export type ChoicePanelDeps = TurnDeps &
  Pick<ChoiceDeps, "eventAsk"> & {
    /** Wires the GM's research buttons, from the GM's chunk (8.6). */
    readonly wireResearch?: (root: ParentNode) => void;
    /** The player's outcome dialogs: who trained (M6 part 2). */
    readonly outcomeAsk?: () => Promise<OutcomeAsk>;
  };

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.bastion.choices`;

export function choicesPanelHtml(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: ChoicePanelDeps,
  l: Localize,
): string {
  // A held event shows only to those who answer it: the GMs.
  const choices = Object.values(readEventChoices(bastion)).filter(
    (choice) => choice.kind !== "held" || mayAnswer(choice, character, deps),
  );
  const peace = bastion.getFlag(MODULE_ID, FLAG.innerPeace) === true;
  if (choices.length === 0 && !peace) return "";
  const items = choices.map((choice) => {
    const event = choiceTitle(choice, deps.port);
    const waiting = choice.kind === "held" ? "heldWaiting" : "waiting";
    const text = escapeHtml(l(`${T}.${waiting}`, { event }));
    return `<li>${text}${choiceButtonsHtml(choice, character, deps)}</li>`;
  });
  if (peace) items.push(`<li>${escapeHtml(l(`${T}.peace`))}</li>`);
  return `<section class="ib-card" data-ib-choices><h3 class="ib-card-title">${escapeHtml(l(`${T}.title`))} ${guideLinkHtml("events", l)}</h3><ul class="ib-list">${items.join("")}</ul></section>`;
}

export function wireChoicesPanel(
  panel: Pick<HTMLElement, "querySelectorAll">,
  character: ActorDocument,
  deps: ChoicePanelDeps,
): void {
  wireChoiceButtons(panel, character, {
    ...deps,
    tell: (answer, key) => tellOutcome(answer, key, deps.port),
  });
}
