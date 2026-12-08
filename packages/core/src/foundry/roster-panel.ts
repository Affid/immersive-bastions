import type { MoveTarget } from "../domain/roster.ts";
import type { TabPart } from "./bastion-window.ts";
import {
  disbandArmy,
  dismissEntry,
  dismissUnplaced,
  readRoster,
  setArmyHeadcount,
  staffRefusal,
  type DismissTarget,
} from "./roster.ts";
import { setDefending } from "./roster-defend.ts";
import { wireDrag } from "./roster-drag.ts";
import { wireHire } from "./roster-hire.ts";
import { rosterHtml } from "./roster-view.ts";
import {
  entryAt,
  move,
  place,
  report,
  T,
  type ContentLike,
  type Drawn,
  type RosterWindowDeps,
} from "./roster-wiring.ts";

export type { RosterWindowDeps } from "./roster-wiring.ts";

/**
 * The roster (docs/PLAN.md 8.4), the Bastion window's Staff tab: "Move
 * to" lists, drag and drop, Dismiss with a confirmation, a Menagerie
 * creature's shield, and Hire in a free place. Built in code, like the
 * Turn Console.
 */

function targetFrom(drawn: Drawn, value: string): MoveTarget | undefined {
  const [kind, roomId, index] = value.split(":");
  if (kind === "move" && roomId) return { kind, roomId };
  if (kind !== "swap" || !roomId) return undefined;
  const entry = entryAt(drawn, `${roomId}:${index ?? ""}`);
  return entry
    ? { kind, roomId, index: entry.index, uuid: entry.uuid }
    : undefined;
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
  for (const select of content.querySelectorAll("[data-ib-place]"))
    select.addEventListener("change", () => {
      const uuid = drawn.data.unplaced[Number(select.dataset.ibPlace)];
      const roomId = select.value ?? "";
      if (uuid !== undefined && roomId) place(drawn, uuid, roomId, deps);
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
    wireHire(content, state, deps);
  },
};
