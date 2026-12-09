import { MODULE_ID } from "../constants.ts";
import type { StopChoice } from "../domain/run.ts";
import { escapeHtml, goldText } from "./html.ts";
import type { StopInfo } from "./run-issue.ts";

/**
 * The question a run asks the GM at a stop. It lives apart from the run
 * window, which loads on demand, because the run engine asks it at any time.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.run`;

/** Foundry's DialogV2 as a question: the action picked, or null when closed. */
export type Choose = (
  title: string,
  content: string,
  buttons: readonly { readonly action: string; readonly label: string }[],
) => Promise<string | null>;

/** The stop dialog's text: which order stopped the run, and why. */
export function stopHtml(stop: StopInfo, l: Localize): string {
  return `<p>${escapeHtml(
    l(`${T}.stop.${stop.reason}`, {
      week: String(stop.week),
      name: stop.character,
      room: stop.room,
      label: stop.label,
      gold: goldText(stop.costGp),
    }),
  )}</p>`;
}

/** Asks the GM at a stop; closing the dialog stops the run. */
export function askWith(
  choose: Choose,
  l: Localize,
): (stop: StopInfo) => Promise<StopChoice> {
  return async (stop) => {
    const buttons = stop.choices.map((c) => ({
      action: c,
      label: l(`${T}.choice.${c}`),
    }));
    const picked = await choose(
      l(`${T}.stop.title`),
      stopHtml(stop, l),
      buttons,
    );
    return stop.choices.find((c) => c === picked) ?? "stop";
  };
}
