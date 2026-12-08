import { MODULE_ID } from "../constants.ts";
import {
  moveTargets,
  type MoveTarget,
  type SlotEntry,
} from "../domain/roster.ts";
import { addDropped } from "./roster-hire.ts";
import {
  entryAt,
  move,
  place,
  report,
  type ContentLike,
  type Drawn,
  type EventLike,
  type RosterWindowDeps,
} from "./roster-wiring.ts";

/**
 * Drag and drop on the Staff tab (docs/PLAN.md 8.4): a hireling's row
 * onto a facility moves it there, or swaps it with the person it is
 * dropped on in a full facility; a hireling with no facility goes into
 * the one it is dropped on; an NPC from the Actors directory or a
 * compendium takes a free place there (roster-hire.ts).
 */

const DRAG_TYPE = `application/x-${MODULE_ID}-staff`;

/** What is being dragged in this client, if it's one of ours. */
type Dragged =
  | { readonly kind: "entry"; readonly entry: SlotEntry }
  | { readonly kind: "loose"; readonly uuid: string };

let dragging: Dragged | undefined;

/** A cancelled drag mustn't turn a later, unrelated drop into a move. */
const stop = (): void => {
  dragging = undefined;
};

/** Where a dragged hireling goes when dropped on a room or a person. */
function dropTarget(
  drawn: Drawn,
  from: SlotEntry,
  roomId: string,
  onto?: SlotEntry,
): MoveTarget | undefined {
  const targets = moveTargets(drawn.data.rooms, from);
  const moveIn = targets.find((t) => t.kind === "move" && t.roomId === roomId);
  if (moveIn) return moveIn;
  return targets.find(
    (t) => t.kind === "swap" && t.roomId === roomId && t.index === onto?.index,
  );
}

function dropped(
  drawn: Drawn,
  roomId: string | undefined,
  deps: RosterWindowDeps,
  onto?: SlotEntry,
): void {
  const from = dragging;
  dragging = undefined;
  if (!from || !roomId) return;
  if (from.kind === "loose") {
    place(drawn, from.uuid, roomId, deps);
    return;
  }
  const to = dropTarget(drawn, from.entry, roomId, onto);
  if (to) move(drawn, from.entry, to, deps);
  else report("full", "", deps);
}

function wireEntries(
  content: ContentLike,
  drawn: Drawn,
  deps: RosterWindowDeps,
): void {
  for (const row of content.querySelectorAll("[data-ib-entry]")) {
    row.addEventListener("dragstart", (event) => {
      const entry = entryAt(drawn, row.dataset.ibEntry);
      dragging = entry ? { kind: "entry", entry } : undefined;
      event.dataTransfer?.setData(DRAG_TYPE, row.dataset.ibEntry ?? "");
    });
    row.addEventListener("dragend", stop);
    row.addEventListener("drop", (event) => {
      if (!dragging) return;
      event.preventDefault?.();
      event.stopPropagation?.();
      const onto = entryAt(drawn, row.dataset.ibEntry);
      dropped(drawn, onto?.roomId, deps, onto);
    });
  }
}

function wireLoose(content: ContentLike, drawn: Drawn): void {
  for (const row of content.querySelectorAll("[data-ib-loose]")) {
    row.addEventListener("dragstart", (event) => {
      const uuid = drawn.data.unplaced[Number(row.dataset.ibLoose)];
      dragging = uuid === undefined ? undefined : { kind: "loose", uuid };
      event.dataTransfer?.setData(DRAG_TYPE, uuid ?? "");
    });
    row.addEventListener("dragend", stop);
  }
}

/** Foundry's drag data for an actor, which it carries as plain text. */
const PLAIN = "text/plain";

const carriesText = (event: EventLike): boolean =>
  event.dataTransfer?.types?.includes(PLAIN) === true;

/** The uuid of an actor dragged from the Actors directory or a compendium. */
function actorDropped(event: EventLike): string | undefined {
  try {
    const data: unknown = JSON.parse(
      event.dataTransfer?.getData?.(PLAIN) ?? "",
    );
    const { type, uuid } = (data ?? {}) as { type?: unknown; uuid?: unknown };
    return type === "Actor" && typeof uuid === "string" ? uuid : undefined;
  } catch {
    return undefined;
  }
}

function wireRooms(
  content: ContentLike,
  drawn: Drawn,
  deps: RosterWindowDeps,
): void {
  for (const room of content.querySelectorAll("[data-ib-room]")) {
    room.addEventListener("dragover", (event) => {
      if (dragging || carriesText(event)) event.preventDefault?.();
    });
    room.addEventListener("drop", (event) => {
      const roomId = room.dataset.ibRoom;
      if (dragging) {
        event.preventDefault?.();
        dropped(drawn, roomId, deps);
        return;
      }
      const uuid = actorDropped(event);
      if (!uuid || !roomId) return;
      event.preventDefault?.();
      addDropped(drawn, roomId, uuid, deps);
    });
  }
}

export function wireDrag(
  content: ContentLike,
  drawn: Drawn,
  deps: RosterWindowDeps,
): void {
  wireEntries(content, drawn, deps);
  wireLoose(content, drawn);
  wireRooms(content, drawn, deps);
}
