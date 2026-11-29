import { MODULE_ID } from "../constants.ts";
import { escapeHtml } from "./html.ts";
import type { ActorDocument } from "./types.ts";

/**
 * A Bastion Events card (docs/PLAN.md 8.7): a title and lines, spoken by
 * the character, with the module's flags that say what it is.
 */
export function eventCardData(
  character: ActorDocument,
  title: string,
  lines: readonly string[],
  flags: Readonly<Record<string, unknown>>,
): object {
  const body = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  return {
    speaker: { actor: character.id, alias: character.name },
    content: `<div class="immersive-bastions-card"><h3>${escapeHtml(title)}</h3>${body}</div>`,
    flags: { [MODULE_ID]: { actorUuid: character.uuid, ...flags } },
  };
}
