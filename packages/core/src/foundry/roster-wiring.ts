import { MODULE_ID } from "../constants.ts";
import type { MoveTarget, SlotEntry } from "../domain/roster.ts";
import type { BusyButton } from "./busy.ts";
import type { GmAnswer } from "./gm-request.ts";
import {
  moveStaff,
  type MoveOutcome,
  type RosterData,
  type RosterDeps,
} from "./roster.ts";
import { placeUnplaced } from "./roster-place.ts";
import type { ActorDocument } from "./types.ts";

/**
 * What the Staff tab's wiring shares (docs/PLAN.md 8.4): the controls as
 * it sees them, what one open window acts on, and moving or placing a
 * hireling with a warning when it is refused.
 */

/** A world NPC as the Add an NPC list knows it. */
export interface NpcChoice {
  readonly uuid: string;
  readonly name: string;
  /** One of the module's actors (staff, defenders, armies): never listed. */
  readonly staff: boolean;
}

export interface RosterWindowDeps extends RosterDeps {
  /** Foundry's yes/no dialog. */
  readonly confirm: (title: string, text: string) => Promise<boolean>;
  readonly onError: (error: unknown) => void;
  /** Asks the active GM's client to run an action (gm-request.ts). */
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  /** The world's NPCs this user owns; every one for a GM. */
  readonly npcs?: () => readonly NpcChoice[];
  /** Foundry's dialog with a small form: its fields, or null. */
  readonly form?: (
    title: string,
    content: string,
    ok: string,
    width?: number,
  ) => Promise<Readonly<Record<string, string>> | null>;
}

export interface EventLike {
  preventDefault?(): void;
  stopPropagation?(): void;
  readonly dataTransfer?: {
    setData(type: string, value: string): void;
    getData?(type: string): string;
    readonly types?: readonly string[];
    effectAllowed?: string;
  } | null;
}

export interface ControlLike extends BusyButton {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  readonly value?: string;
  addEventListener(event: string, fn: (event: EventLike) => void): void;
}

export interface ContentLike {
  innerHTML: string;
  readonly style: Record<string, string>;
  querySelectorAll(selector: string): Iterable<ControlLike>;
}

/** What one open window acts on: its character and what it last drew. */
export interface Drawn {
  readonly character: ActorDocument;
  readonly data: RosterData;
  readonly redraw: () => void;
}

export const T = `${MODULE_ID}.roster`;

/** The hireling entry a control names, as it was drawn. */
export function entryAt(
  drawn: Drawn,
  key: string | undefined,
): SlotEntry | undefined {
  const [roomId, index] = (key ?? "").split(":");
  const i = Number(index);
  const room = drawn.data.rooms.find((r) => r.id === roomId);
  const uuid = room?.hirelings[i];
  return room && uuid !== undefined
    ? { roomId: room.id, index: i, uuid }
    : undefined;
}

export function report(
  outcome: string,
  ok: string,
  deps: RosterWindowDeps,
): void {
  if (outcome !== ok)
    deps.port.notify("warn", deps.port.localize(`${T}.outcome.${outcome}`));
}

/** A refused change warns and draws the tab again. */
function settle(
  drawn: Drawn,
  done: Promise<MoveOutcome>,
  deps: RosterWindowDeps,
): void {
  done
    .then((outcome) => {
      report(outcome, "moved", deps);
      if (outcome !== "moved") drawn.redraw();
    })
    .catch(deps.onError);
}

export function move(
  drawn: Drawn,
  from: SlotEntry,
  to: MoveTarget,
  deps: RosterWindowDeps,
): void {
  settle(drawn, moveStaff(drawn.character, from, to, deps), deps);
}

/** A hireling with no facility goes into one. */
export function place(
  drawn: Drawn,
  uuid: string,
  roomId: string,
  deps: RosterWindowDeps,
): void {
  settle(drawn, placeUnplaced(drawn.character, uuid, roomId, deps), deps);
}
