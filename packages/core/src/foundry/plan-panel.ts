import { MODULE_ID } from "../constants.ts";
import {
  moveOrder,
  planCosts,
  removeOrder,
  roomOf,
  setRepeat,
  type PlanCosts,
  type QueuedOrder,
  type RoomPlan,
  type WeekPlan,
} from "../domain/week-plan.ts";
import { escapeHtml } from "./html.ts";
import {
  queueableActivities,
  queueOrder,
  type QueueDeps,
} from "./queue-order.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";
import { editPlan, readPlan } from "./week-plan-store.ts";

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface PlanRoomView {
  readonly id: string;
  readonly name: string;
  /** The room's orders that can be queued, each by its activity. */
  readonly orders: readonly {
    readonly activityId: string;
    readonly order: string;
  }[];
  readonly room: RoomPlan;
}

export interface PlanPanelState {
  readonly rooms: readonly PlanRoomView[];
  readonly costs: PlanCosts;
  /** Entries that couldn't be read and were left out. */
  readonly dropped: number;
  readonly canManage: boolean;
}

const T = `${MODULE_ID}.plan`;

// The module has no stylesheet.
const ROW = "display: flex; flex-wrap: wrap; align-items: center; gap: 0.4em";
const LIST = "margin: 0.25em 0 0.5em 1.25em; padding: 0";
const ICON = "flex: 0 0 auto; width: auto; padding: 0 0.4em; line-height: 1.6";
const GROW = "flex: 1 1 12em";
const ROOM = "margin-bottom: 0.75em";

interface IconButton {
  readonly action: string;
  readonly icon: string;
  readonly disabled?: boolean;
}

function iconButton(
  b: IconButton,
  roomId: string,
  entry: QueuedOrder,
  l: Localize,
): string {
  const label = escapeHtml(l(`${T}.action.${b.action}`));
  const disabled = b.disabled ? " disabled" : "";
  return `<button type="button" data-ib-plan-action="${b.action}" data-ib-plan-room="${escapeHtml(roomId)}" data-ib-plan-entry="${escapeHtml(entry.id)}" title="${label}" aria-label="${label}" style="${ICON}"${disabled}><i class="fa-solid ${b.icon}" inert></i></button>`;
}

const entryText = (entry: QueuedOrder, l: Localize): string =>
  l(`${T}.entry`, {
    label: entry.label,
    days: String(entry.config.costs.days),
    gold: String(entry.config.costs.gold),
  });

function entryRow(
  entry: QueuedOrder,
  buttons: readonly IconButton[],
  roomId: string,
  state: PlanPanelState,
  l: Localize,
): string {
  const controls = state.canManage
    ? buttons.map((b) => iconButton(b, roomId, entry, l)).join("")
    : "";
  return `<span style="${GROW}">${escapeHtml(entryText(entry, l))}</span>${controls}`;
}

function queueList(
  view: PlanRoomView,
  state: PlanPanelState,
  l: Localize,
): string {
  const { queue } = view.room;
  if (queue.length === 0) return "";
  const rows = queue.map((entry, i) => {
    const buttons: IconButton[] = [
      { action: "up", icon: "fa-arrow-up", disabled: i === 0 },
      {
        action: "down",
        icon: "fa-arrow-down",
        disabled: i === queue.length - 1,
      },
      { action: "repeat", icon: "fa-repeat" },
      { action: "remove", icon: "fa-xmark" },
    ];
    return `<li style="${ROW}">${entryRow(entry, buttons, view.id, state, l)}</li>`;
  });
  return `<ol style="${LIST}">${rows.join("")}</ol>`;
}

function repeatLine(
  view: PlanRoomView,
  state: PlanPanelState,
  l: Localize,
): string {
  const { repeat } = view.room;
  if (!repeat) return "";
  const buttons: IconButton[] = [
    { action: "unrepeat", icon: "fa-ban" },
    { action: "remove", icon: "fa-xmark" },
  ];
  return `<p style="${ROW}"><i class="fa-solid fa-repeat" inert></i> ${escapeHtml(l(`${T}.everyWeek`))} ${entryRow(repeat, buttons, view.id, state, l)}</p>`;
}

function queueButtons(
  view: PlanRoomView,
  state: PlanPanelState,
  l: Localize,
): string {
  if (!state.canManage) return "";
  return view.orders
    .map(
      (o) =>
        `<button type="button" data-ib-plan-queue="${escapeHtml(o.activityId)}" data-ib-plan-room="${escapeHtml(view.id)}" style="${ICON}"><i class="fa-solid fa-plus" inert></i> ${escapeHtml(l(`${T}.queue`, { order: l(`DND5E.FACILITY.Orders.${o.order}.inf`) }))}</button>`,
    )
    .join("");
}

function roomHtml(
  view: PlanRoomView,
  state: PlanPanelState,
  l: Localize,
): string {
  const empty =
    view.room.queue.length === 0 && !view.room.repeat
      ? `<p class="hint">${escapeHtml(l(`${T}.empty`))}</p>`
      : "";
  return [
    `<li data-ib-plan-room="${escapeHtml(view.id)}" style="${ROOM}">`,
    `<div style="${ROW}"><strong style="${GROW}">${escapeHtml(view.name)}</strong>${queueButtons(view, state, l)}</div>`,
    queueList(view, state, l),
    repeatLine(view, state, l),
    empty,
    `</li>`,
  ].join("");
}

/** The week plan on the Bastion tab: each room's queue and its repeat. */
export function planPanelHtml(state: PlanPanelState, l: Localize): string {
  if (state.rooms.length === 0) return "";
  const { costs } = state;
  const dropped =
    state.dropped > 0
      ? `<p class="hint">${escapeHtml(l(`${T}.dropped`, { count: String(state.dropped) }))}</p>`
      : "";
  return [
    `<section class="immersive-bastions-plan">`,
    `<h3 class="icon"><i class="fa-solid fa-list-ol" inert></i> <span class="roboto-upper">${escapeHtml(l(`${T}.title`))}</span></h3>`,
    `<p class="hint">${escapeHtml(l(`${T}.intro`))}</p>`,
    `<p>${escapeHtml(
      l(`${T}.totals`, {
        oneOffs: String(costs.oneOffs),
        oneOffGp: String(costs.oneOffGp),
        repeats: String(costs.repeats),
        repeatGp: String(costs.repeatGp),
      }),
    )}</p>`,
    dropped,
    `<ul class="unlist">${state.rooms.map((r) => roomHtml(r, state, l)).join("")}</ul>`,
    `</section>`,
  ].join("");
}

/** The change a button asks for, if it's one the panel knows. */
export function planEdit(
  action: string,
  roomId: string,
  entryId: string,
): ((plan: WeekPlan) => WeekPlan) | undefined {
  switch (action) {
    case "up":
      return (p) => moveOrder(p, roomId, entryId, -1);
    case "down":
      return (p) => moveOrder(p, roomId, entryId, 1);
    case "remove":
      return (p) => removeOrder(p, roomId, entryId);
    case "repeat":
      return (p) => setRepeat(p, roomId, entryId, true);
    case "unrepeat":
      return (p) => setRepeat(p, roomId, entryId, false);
    default:
      return undefined;
  }
}

export type PlanPanelDeps = QueueDeps & {
  readonly onError: (error: unknown) => void;
};

/** Notices for what queueing did; a closed dialog or refused limits say nothing more. */
const QUIET: ReadonlySet<string> = new Set(["cancelled", "refused"]);

async function runQueue(
  character: ActorDocument,
  roomId: string,
  activityId: string,
  deps: PlanPanelDeps,
): Promise<void> {
  const facility = character.items.get(roomId);
  if (!isFacility(facility)) return;
  const outcome = await queueOrder(character, facility, activityId, deps);
  if (QUIET.has(outcome)) return;
  deps.port.notify(
    outcome === "queued" ? "info" : "warn",
    deps.port.localize(`${T}.outcome.${outcome}`),
  );
}

/** One click handler for the whole section. */
export function wirePlan(
  section: Element,
  app: { render(): unknown },
  character: ActorDocument,
  deps: PlanPanelDeps,
): void {
  section.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>(
      "button[data-ib-plan-queue], button[data-ib-plan-action]",
    );
    const roomId = button?.dataset.ibPlanRoom;
    if (!button || !roomId) return;
    const { ibPlanQueue, ibPlanAction, ibPlanEntry } = button.dataset;
    const edit = planEdit(ibPlanAction ?? "", roomId, ibPlanEntry ?? "");
    const work = ibPlanQueue
      ? runQueue(character, roomId, ibPlanQueue, deps)
      : edit && editPlan(character, roomId, edit, deps);
    if (!work) return;
    button.disabled = true;
    work
      .then(() => app.render())
      .catch((error: unknown) => {
        button.disabled = false;
        deps.onError(error);
      });
  });
}

/** The week plan of the character's rooms that take orders. */
export function planState(
  character: ActorDocument,
  deps: { readonly canManage: (character: ActorDocument) => boolean },
): PlanPanelState {
  const { plan, dropped } = readPlan(character);
  const rooms = (character.items.filter(isFacility) as FacilityItem[]).flatMap(
    (facility) => {
      const orders = queueableActivities(facility);
      if (orders.length === 0) return [];
      const room = roomOf(plan, facility.id);
      return [{ id: facility.id, name: facility.name, orders, room }];
    },
  );
  return {
    rooms,
    costs: planCosts(
      plan,
      rooms.map((r) => r.id),
    ),
    dropped,
    canManage: deps.canManage(character),
  };
}
