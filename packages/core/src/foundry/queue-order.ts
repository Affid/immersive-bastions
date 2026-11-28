import { MODULE_ID } from "../constants.ts";
import {
  cleanOrderConfig,
  isQueueable,
  type OrderConfig,
} from "../domain/order-config.ts";
import {
  addOrder,
  isFull,
  MAX_LABEL,
  roomOf,
  type QueuedOrder,
} from "../domain/week-plan.ts";
import { MENAGERIE } from "../domain/menagerie.ts";
import { WAR_ROOM } from "../domain/war-room.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { capsAllow, type CapsDeps } from "./orders.ts";
import type { FoundryPort } from "./port.ts";
import { queueDialogOf, type UsageDialogClass } from "./queue-dialog.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { editPlan, readPlan, type PlanDeps } from "./week-plan-store.ts";

export type QueueDeps = PlanDeps & CapsDeps;

export type QueueOutcome =
  | "queued"
  | "cancelled"
  | "forbidden"
  | "no-bastion"
  | "not-an-order"
  | "full"
  | "invalid"
  | "refused";

/** dnd5e's activity on a facility, as far as queueing reads it. */
interface ActivityLike {
  readonly id: string;
  readonly type: string;
  readonly order?: string;
  readonly metadata?: {
    readonly usage?: { readonly dialog?: UsageDialogClass };
  };
}

interface ActivityCollection {
  get(id: string): ActivityLike | undefined;
  values(): Iterable<ActivityLike>;
}

const T = `${MODULE_ID}.plan`;

function activitiesOf(facility: FacilityItem): ActivityCollection | undefined {
  const { activities } = facility.system as { activities?: ActivityCollection };
  return typeof activities?.get === "function" ? activities : undefined;
}

const queueable = (
  a: ActivityLike | undefined,
): a is ActivityLike & { order: string } =>
  a?.type === "order" && typeof a.order === "string" && isQueueable(a.order);

/** Every order the room offers, each by its activity, to issue now. */
export function orderActivities(
  facility: FacilityItem,
): readonly { readonly activityId: string; readonly order: string }[] {
  const activities = activitiesOf(facility);
  if (!activities) return [];
  return [...activities.values()].flatMap((a) =>
    a.type === "order" && typeof a.order === "string"
      ? [{ activityId: a.id, order: a.order }]
      : [],
  );
}

/** Rooms whose recruit is chosen when issued, which a queue can't hold yet. */
const PICKED_RECRUITS: ReadonlySet<string> = new Set([MENAGERIE, WAR_ROOM]);

/** The room's orders that can be queued, each by its activity. */
export function queueableActivities(
  facility: FacilityItem,
): readonly { readonly activityId: string; readonly order: string }[] {
  const activities = activitiesOf(facility);
  if (!activities) return [];
  const picked = PICKED_RECRUITS.has(facility.system.type.subtype);
  return [...activities.values()]
    .filter(queueable)
    .filter((a) => !(picked && a.order === "recruit"))
    .map((a) => ({ activityId: a.id, order: a.order }));
}

const orderName = (order: string, port: FoundryPort): string =>
  port.localize(`DND5E.FACILITY.Orders.${order}.inf`);

function itemName(uuid: string, port: FoundryPort): string {
  const found = port.fromUuidSync(uuid) as { name?: unknown } | undefined;
  return typeof found?.name === "string"
    ? found.name
    : port.localize(`${MODULE_ID}.console.unknownItem`);
}

function details(
  order: string,
  config: OrderConfig,
  port: FoundryPort,
): string {
  if (config.craft) {
    const { quantity } = config.craft;
    const many =
      order === "harvest" && quantity && quantity > 1
        ? ` × ${String(quantity)}`
        : "";
    return `${itemName(config.craft.item, port)}${many}`;
  }
  if (order === "trade" && config.trade)
    return port.localize(`${T}.${config.trade.sell ? "sell" : "buy"}`);
  return "";
}

/** What the owner sees for a queued order, such as "Craft: Longsword". */
export function orderLabel(
  order: string,
  config: OrderConfig,
  port: FoundryPort,
): string {
  const more = details(order, config, port);
  const label = more
    ? `${orderName(order, port)}: ${more}`
    : orderName(order, port);
  return label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL - 1)}…` : label;
}

/** dnd5e's order dialog, saying it queues; undefined when it's closed. */
async function askDialog(
  base: UsageDialogClass,
  activity: ActivityLike,
  port: FoundryPort,
): Promise<unknown> {
  const dialog = queueDialogOf(base, {
    button: port.localize(`${T}.dialogButton`),
    subtitle: (order) =>
      port.localize(`${T}.dialogSubtitle`, { order: orderName(order, port) }),
  });
  try {
    return await dialog.create(activity, { consume: false });
  } catch (error: unknown) {
    // dnd5e rejects with nothing when the dialog is closed.
    if (error === undefined) return undefined;
    throw error;
  }
}

/**
 * Opens dnd5e's own order dialog for the room and saves the choice to the
 * week plan instead of issuing it: no chat card, no progress, no cost.
 * dnd5e's own checks on issuing (the same order running, a room shut
 * down) don't apply to a plan; the crafting limits do.
 */
export async function queueOrder(
  character: ActorDocument,
  facility: FacilityItem,
  activityId: string,
  deps: QueueDeps,
): Promise<QueueOutcome> {
  if (!deps.canManage(character)) return "forbidden";
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return "no-bastion";
  const activity = activitiesOf(facility)?.get(activityId);
  const base = activity?.metadata?.usage?.dialog;
  if (!queueable(activity) || !base) return "not-an-order";
  if (isFull(roomOf(readPlan(character).plan, facility.id))) return "full";
  const raw = await askDialog(base, activity, deps.port);
  if (raw === undefined) return "cancelled";
  const config = cleanOrderConfig(raw);
  if (!config) return "invalid";
  if (!capsAllow(facility, activity.order, config.craft?.item, deps))
    return "refused";
  const entry: QueuedOrder = {
    id: deps.port.randomId(),
    activityId,
    order: activity.order,
    config,
    label: orderLabel(activity.order, config, deps.port),
  };
  await editPlan(
    character,
    facility.id,
    (plan) =>
      isFull(roomOf(plan, facility.id))
        ? plan
        : addOrder(plan, facility.id, entry),
    deps,
  );
  const saved = roomOf(readPlan(character).plan, facility.id).queue.some(
    (o) => o.id === entry.id,
  );
  return saved ? "queued" : "full";
}
