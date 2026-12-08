import { refusalText } from "./gm-refusal.ts";
import type { GmAnswer } from "./gm-request.ts";
import {
  report,
  type ContentLike,
  type Drawn,
  type RosterWindowDeps,
} from "./roster-wiring.ts";
import { STAFF_ADD_ACTION } from "./staff-add-action.ts";

/**
 * A free hireling place on the Staff tab (docs/PLAN-PLAY-FIXES.md 11):
 * Hire asks the active GM's client, which makes the hireling, files it
 * and puts it in the facility.
 */

/** What the GM's client may answer; anything else reads as a stale roster. */
const OUTCOMES: ReadonlySet<string> = new Set([
  "hired",
  "added",
  "full",
  "fixed",
  "gone",
  "taken",
  "unseen",
  "not-npc",
  "away",
  "out-of-commission",
]);
const DONE: ReadonlySet<string> = new Set(["hired", "added"]);

/** Warns of a refusal; true when the place was filled. */
function tell(answer: GmAnswer, deps: RosterWindowDeps): boolean {
  if (!answer.ok) {
    deps.port.notify("warn", refusalText(answer.code, deps.port));
    return false;
  }
  const value = typeof answer.value === "string" ? answer.value : "";
  const outcome = OUTCOMES.has(value) ? value : "gone";
  if (DONE.has(outcome)) return true;
  report(outcome, "", deps);
  return false;
}

/** Asks the active GM's client to fill a free place in the facility. */
export async function askPlace(
  drawn: Drawn,
  roomId: string,
  deps: RosterWindowDeps,
  actorUuid?: string,
): Promise<void> {
  const answer = await deps.askGm(STAFF_ADD_ACTION, {
    characterUuid: drawn.character.uuid,
    roomId,
    ...(actorUuid === undefined ? {} : { actorUuid }),
  });
  // Filled, the facility's update draws the tab again.
  if (!tell(answer, deps)) drawn.redraw();
}

export function wireHire(
  content: ContentLike,
  drawn: Drawn,
  deps: RosterWindowDeps,
): void {
  for (const button of content.querySelectorAll("[data-ib-hire]"))
    button.addEventListener("click", () => {
      const roomId = button.dataset.ibHire;
      if (roomId) askPlace(drawn, roomId, deps).catch(deps.onError);
    });
}
