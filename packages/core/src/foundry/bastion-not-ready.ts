import { MODULE_ID } from "../constants.ts";
import { hasFacilities } from "./bastion-actor.ts";
import { escapeHtml } from "./html.ts";
import type { ActorDocument } from "./types.ts";

/**
 * What the Bastion window's tabs say while a character has no bastion
 * actor (docs/PLAN.md 13, item 354). One comes with the first facility, so a
 * character with none waits for a facility, not for a GM.
 */
export function notReadyHtml(
  character: ActorDocument,
  l: (key: string) => string,
): string {
  const key = hasFacilities(character) ? "notReady" : "noFacilities";
  return `<p class="ib-muted">${escapeHtml(l(`${MODULE_ID}.bastion.${key}`))}</p>`;
}
