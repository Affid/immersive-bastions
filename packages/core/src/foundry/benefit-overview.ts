import { MODULE_ID } from "../constants.ts";
import { readMeditation } from "../domain/fortify.ts";
import { flag, FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Fortify Self under way, on the Overview (docs/PLAN.md 8.6, M6 part 2):
 * the room and the days so far.
 */
type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

/** The meditation's room and days; undefined when none runs. */
export function meditationOf(
  character: ActorDocument,
  bastion: ActorDocument,
): { readonly room: string; readonly days: number } | undefined {
  const meditation = readMeditation(flag(bastion, FLAG.meditation));
  if (!meditation) return undefined;
  const room = character.items.get(meditation.facilityId)?.name ?? "";
  return { room, days: meditation.days };
}

export function meditationLineHtml(
  character: ActorDocument,
  bastion: ActorDocument,
  l: Localize,
): string {
  const meditation = meditationOf(character, bastion);
  if (!meditation) return "";
  const text = l(`${MODULE_ID}.benefits.overview.meditating`, {
    room: meditation.room,
    days: String(meditation.days),
  });
  return `<section class="ib-section"><p>${escapeHtml(text)}</p></section>`;
}
