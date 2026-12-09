import { MODULE_ID } from "../constants.ts";
import type { Words } from "../domain/draw-rooms.ts";
import { escapeHtml } from "./html.ts";

/**
 * The GM's line in the Facilities tab's slot bar (docs/PLAN-PLAY-FIXES.md
 * 8): "Draw rooms on this scene" with how many facilities aren't drawn on
 * the scene being viewed yet, or what keeps it from being offered.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.draw`;

/** `words` counts the facilities left on the viewed scene; none, no scene. */
export function drawLineHtml(words: Words | undefined, l: Localize): string {
  const text = words ? l(`${T}.${words.key}`, words.data) : l(`${T}.noScene`);
  const offer = words && words.key !== "allDrawn";
  const draw = offer
    ? `<button type="button" class="ib-btn ib-primary" data-ib-room-draw-all>${escapeHtml(l(`${T}.drawAll`))}</button>`
    : "";
  return `<div class="ib-row ib-wide">${draw}<span class="ib-muted">${escapeHtml(text)}</span></div>`;
}
