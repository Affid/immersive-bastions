import { MODULE_ID } from "../constants.ts";
import {
  moveTargets,
  type MoveTarget,
  type SlotEntry,
} from "../domain/roster.ts";
import type { TabPart } from "./bastion-window.ts";
import {
  disbandArmy,
  dismissEntry,
  dismissUnplaced,
  moveStaff,
  readRoster,
  setArmyHeadcount,
  staffRefusal,
  type DismissTarget,
  type RosterData,
  type RosterDeps,
} from "./roster.ts";
import { setDefending } from "./roster-defend.ts";
import { rosterHtml } from "./roster-view.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The roster (docs/PLAN.md, 8.4), the Bastion window's Staff tab: "Move
 * to" lists, drag and drop, Dismiss with a confirmation, and a Menagerie
 * creature's shield. Built in code, like the Turn Console.
 */

export interface RosterWindowDeps extends RosterDeps {
  /** Foundry's yes/no dialog. */
  readonly confirm: (title: string, text: string) => Promise<boolean>;
  readonly onError: (error: unknown) => void;
}

interface EventLike {
  preventDefault?(): void;
  stopPropagation?(): void;
  readonly dataTransfer?: {
    setData(type: string, value: string): void;
    effectAllowed?: string;
  } | null;
}

interface ControlLike {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  readonly value?: string;
  addEventListener(event: string, fn: (event: EventLike) => void): void;
}

interface ContentLike {
  innerHTML: string;
  readonly style: Record<string, string>;
  querySelectorAll(selector: string): Iterable<ControlLike>;
}

/** What one open window acts on: its character and what it last drew. */
interface Drawn {
  readonly character: ActorDocument;
  readonly data: RosterData;
  readonly redraw: () => void;
}

const T = `${MODULE_ID}.roster`;
const DRAG_TYPE = `application/x-${MODULE_ID}-staff`;

/** The entry being dragged in this client, if it's one of ours. */
let dragging: SlotEntry | undefined;

function entryAt(drawn: Drawn, key: string | undefined): SlotEntry | undefined {
  const [roomId, index] = (key ?? "").split(":");
  const i = Number(index);
  const room = drawn.data.rooms.find((r) => r.id === roomId);
  const uuid = room?.hirelings[i];
  return room && uuid !== undefined
    ? { roomId: room.id, index: i, uuid }
    : undefined;
}

function targetFrom(drawn: Drawn, value: string): MoveTarget | undefined {
  const [kind, roomId, index] = value.split(":");
  if (kind === "move" && roomId) return { kind, roomId };
  if (kind !== "swap" || !roomId) return undefined;
  const entry = entryAt(drawn, `${roomId}:${index ?? ""}`);
  return entry
    ? { kind, roomId, index: entry.index, uuid: entry.uuid }
    : undefined;
}

function report(outcome: string, ok: string, deps: RosterWindowDeps): void {
  if (outcome !== ok)
    deps.port.notify("warn", deps.port.localize(`${T}.outcome.${outcome}`));
}

function move(
  drawn: Drawn,
  from: SlotEntry,
  to: MoveTarget,
  deps: RosterWindowDeps,
): void {
  moveStaff(drawn.character, from, to, deps)
    .then((outcome) => {
      report(outcome, "moved", deps);
      if (outcome !== "moved") drawn.redraw();
    })
    .catch(deps.onError);
}

async function confirmed(
  name: string,
  deps: RosterWindowDeps,
): Promise<boolean> {
  const l = deps.port.localize.bind(deps.port);
  return deps.confirm(
    l(`${T}.confirm.title`),
    l(`${T}.confirm.text`, { name }),
  );
}

function dismissTarget(
  drawn: Drawn,
  key: string | undefined,
): DismissTarget | undefined {
  const [roomId, prop, index] = (key ?? "").split(":");
  if (prop !== "hirelings" && prop !== "defenders") return undefined;
  const i = Number(index);
  const uuid = drawn.data.rooms.find((r) => r.id === roomId)?.[prop][i];
  return roomId && uuid !== undefined
    ? { roomId, prop, index: i, uuid }
    : undefined;
}

const nameOf = (drawn: Drawn, uuid: string): string =>
  drawn.data.people.get(uuid)?.name ?? "";

async function dismiss(
  drawn: Drawn,
  key: string | undefined,
  deps: RosterWindowDeps,
): Promise<void> {
  const target = dismissTarget(drawn, key);
  if (!target || !(await confirmed(nameOf(drawn, target.uuid), deps))) return;
  report(await dismissEntry(drawn.character, target, deps), "dismissed", deps);
}

/** Turns a creature's defending the other way from what was drawn. */
async function toggleDefend(
  drawn: Drawn,
  key: string | undefined,
  deps: RosterWindowDeps,
): Promise<void> {
  const target = dismissTarget(drawn, key);
  if (!target) return;
  const defends = drawn.data.people.get(target.uuid)?.defends !== false;
  report(
    await setDefending(drawn.character, target, !defends, deps),
    "set",
    deps,
  );
}

async function letGo(
  drawn: Drawn,
  key: string | undefined,
  deps: RosterWindowDeps,
): Promise<void> {
  const uuid = drawn.data.unplaced[Number(key)];
  if (uuid === undefined || !(await confirmed(nameOf(drawn, uuid), deps)))
    return;
  report(await dismissUnplaced(drawn.character, uuid, deps), "dismissed", deps);
}

function wireLists(
  content: ContentLike,
  drawn: Drawn,
  deps: RosterWindowDeps,
): void {
  for (const select of content.querySelectorAll("[data-ib-move]"))
    select.addEventListener("change", () => {
      const from = entryAt(drawn, select.dataset.ibMove);
      const to = targetFrom(drawn, select.value ?? "");
      if (from && to) move(drawn, from, to, deps);
    });
  for (const button of content.querySelectorAll("[data-ib-dismiss]"))
    button.addEventListener("click", () => {
      dismiss(drawn, button.dataset.ibDismiss, deps).catch(deps.onError);
    });
  for (const button of content.querySelectorAll("[data-ib-unplaced]"))
    button.addEventListener("click", () => {
      letGo(drawn, button.dataset.ibUnplaced, deps).catch(deps.onError);
    });
  for (const button of content.querySelectorAll("[data-ib-defend]"))
    button.addEventListener("click", () => {
      toggleDefend(drawn, button.dataset.ibDefend, deps).catch(deps.onError);
    });
  wireArmy(content, drawn, deps);
}

async function disband(
  drawn: Drawn,
  roomId: string | undefined,
  deps: RosterWindowDeps,
): Promise<void> {
  const army = drawn.data.armies.find((a) => a.roomId === roomId);
  if (!army || !(await confirmed(army.name, deps))) return;
  report(
    await disbandArmy(drawn.character, army.roomId, deps),
    "dismissed",
    deps,
  );
}

function wireArmy(
  content: ContentLike,
  drawn: Drawn,
  deps: RosterWindowDeps,
): void {
  for (const button of content.querySelectorAll("[data-ib-disband]"))
    button.addEventListener("click", () => {
      disband(drawn, button.dataset.ibDisband, deps).catch(deps.onError);
    });
  for (const field of content.querySelectorAll("[data-ib-guards]"))
    field.addEventListener("change", () => {
      const roomId = field.dataset.ibGuards ?? "";
      setArmyHeadcount(drawn.character, roomId, Number(field.value), deps)
        .then((outcome) => {
          report(outcome, "moved", deps);
        })
        .catch(deps.onError);
    });
}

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
  const to = dropTarget(drawn, from, roomId, onto);
  if (to) move(drawn, from, to, deps);
  else report("full", "", deps);
}

function wireDrag(
  content: ContentLike,
  drawn: Drawn,
  deps: RosterWindowDeps,
): void {
  for (const row of content.querySelectorAll("[data-ib-entry]")) {
    row.addEventListener("dragstart", (event) => {
      dragging = entryAt(drawn, row.dataset.ibEntry);
      event.dataTransfer?.setData(DRAG_TYPE, row.dataset.ibEntry ?? "");
    });
    row.addEventListener("dragend", () => {
      // A cancelled drag mustn't turn a later, unrelated drop into a move.
      dragging = undefined;
    });
    row.addEventListener("drop", (event) => {
      if (!dragging) return;
      event.preventDefault?.();
      event.stopPropagation?.();
      const onto = entryAt(drawn, row.dataset.ibEntry);
      dropped(drawn, onto?.roomId, deps, onto);
    });
  }
  for (const room of content.querySelectorAll("[data-ib-room]")) {
    room.addEventListener("dragover", (event) => {
      if (dragging) event.preventDefault?.();
    });
    room.addEventListener("drop", (event) => {
      if (!dragging) return;
      event.preventDefault?.();
      dropped(drawn, room.dataset.ibRoom, deps);
    });
  }
}

/**
 * The Bastion window's Staff tab: the roster, drawn and wired in its
 * panel. The window redraws it as documents change.
 */
export const staffPart: TabPart<RosterWindowDeps> = {
  tab: "staff",
  html: (character, deps, l) => {
    const data = readRoster(character, deps);
    const refusal = staffRefusal(character, deps);
    return rosterHtml({ data, refusal, gm: deps.isGM() }, l);
  },
  wire: (panel, app, character, deps) => {
    const content = panel as unknown as ContentLike;
    const state: Drawn = {
      character,
      data: readRoster(character, deps),
      redraw: () => {
        Promise.resolve(app.render()).catch(deps.onError);
      },
    };
    wireLists(content, state, deps);
    wireDrag(content, state, deps);
  },
};
