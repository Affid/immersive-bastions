import { refusalText } from "./gm-refusal.ts";
import type { GmAnswer } from "./gm-request.ts";
import { freeHirelingSlots } from "../domain/roster.ts";
import { escapeHtml } from "./html.ts";
import { freeRooms } from "./roster-place.ts";
import {
  report,
  T,
  type ContentLike,
  type Drawn,
  type NpcChoice,
  type RosterWindowDeps,
} from "./roster-wiring.ts";
import { STAFF_ADD_ACTION } from "./staff-add-action.ts";

/**
 * A free hireling place on the Staff tab (docs/PLAN-PLAY-FIXES.md 11):
 * Hire, Add an NPC from a list, or an NPC dropped on the facility. Each
 * asks the active GM's client, which checks it all again and fills the
 * place.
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

/** The GM's one press: a hire per free place, stopping at a refusal. */
async function hireAll(
  drawn: Drawn,
  roomId: string,
  deps: RosterWindowDeps,
): Promise<void> {
  const room = drawn.data.rooms.find((r) => r.id === roomId);
  const places = room ? freeHirelingSlots(room) : 0;
  for (let i = 0; i < places; i++) {
    const answer = await deps.askGm(STAFF_ADD_ACTION, {
      characterUuid: drawn.character.uuid,
      roomId,
    });
    if (!tell(answer, deps)) {
      drawn.redraw();
      return;
    }
  }
}

/** An actor dropped on a facility: asked for if the facility has room. */
export function addDropped(
  drawn: Drawn,
  roomId: string,
  uuid: string,
  deps: RosterWindowDeps,
): void {
  if (freeRooms(drawn.data).some((r) => r.id === roomId))
    askPlace(drawn, roomId, deps, uuid).catch(deps.onError);
  else report("full", "", deps);
}

const FIELD = "actor";

/** Wide enough for an NPC's whole name in the list, in pixels. */
const PICK_WIDTH = 360;

/** The NPCs that could take the place: not the module's, not here yet. */
function choices(
  drawn: Drawn,
  npcs: readonly NpcChoice[],
): readonly NpcChoice[] {
  const here = new Set(
    drawn.data.rooms.flatMap((r) => [...r.hirelings, ...r.defenders]),
  );
  return npcs
    .filter((n) => !n.staff && !here.has(n.uuid))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function pickHtml(options: readonly NpcChoice[], label: string): string {
  const list = options
    .map(
      (o) =>
        `<option value="${escapeHtml(o.uuid)}">${escapeHtml(o.name)}</option>`,
    )
    .join("");
  return `<div class="form-group"><label for="ib-npc-pick">${escapeHtml(label)}</label><div class="form-fields"><select id="ib-npc-pick" name="${FIELD}">${list}</select></div></div>`;
}

/** Add an NPC: a dialog listing the NPCs that could take the place. */
async function addNpc(
  drawn: Drawn,
  roomId: string,
  deps: RosterWindowDeps,
): Promise<void> {
  const room = drawn.data.rooms.find((r) => r.id === roomId);
  if (!room || !deps.npcs || !deps.form) return;
  const l = deps.port.localize.bind(deps.port);
  const options = choices(drawn, deps.npcs());
  if (options.length === 0) {
    deps.port.notify("info", l(`${T}.add.none`));
    return;
  }
  const fields = await deps.form(
    l(`${T}.add.in`, { room: room.name }),
    pickHtml(options, l(`${T}.add.label`)),
    l(`${T}.add.confirm`),
    PICK_WIDTH,
  );
  const uuid = fields?.[FIELD];
  if (uuid && options.some((o) => o.uuid === uuid))
    await askPlace(drawn, roomId, deps, uuid);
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
  for (const button of content.querySelectorAll("[data-ib-staff]"))
    button.addEventListener("click", () => {
      const roomId = button.dataset.ibStaff;
      if (roomId) hireAll(drawn, roomId, deps).catch(deps.onError);
    });
  for (const button of content.querySelectorAll("[data-ib-add]"))
    button.addEventListener("click", () => {
      const roomId = button.dataset.ibAdd;
      if (roomId) addNpc(drawn, roomId, deps).catch(deps.onError);
    });
}
