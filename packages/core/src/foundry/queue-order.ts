import { CHANGE_DAYS, readGardenChange } from "../domain/modes.ts";
import { changesGarden, gardenLabel, gardenQuestion } from "./garden-ask.ts";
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
  type QueuedRecruit,
} from "../domain/week-plan.ts";
import { choosesRecruit, recruitCosts } from "../domain/recruit.ts";
import { recruitsAhead } from "../domain/recruit-ahead.ts";
import {
  asksQuestion,
  questionDays,
  questionFits,
  questionKinds,
} from "../domain/order-questions.ts";
import type { ResearchNote } from "../domain/research.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { flag, FLAG } from "./flags.ts";
import { capsAllow, type CapsDeps } from "./orders.ts";
import type { FoundryPort } from "./port.ts";
import { queueDialogOf, type UsageDialogClass } from "./queue-dialog.ts";
import type { RecruitDialogs } from "./recruit-issue.ts";
import { chooseRecruit } from "./recruit-pick.ts";
import type { OutcomeAsk } from "./research-ask.ts";
import { recruitOf } from "./room-store.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { editPlan, readPlan, type PlanDeps } from "./week-plan-store.ts";
import { roomKind } from "../domain/room-kind.ts";

export type QueueDeps = PlanDeps &
  CapsDeps & {
    /** The note asked before research at a lore room (8.6). */
    readonly outcomeAsk?: () => Promise<OutcomeAsk>;
    /** The recruit pickers' dialogs, for a Menagerie's or War Room's recruit. */
    readonly recruitDialogs?: RecruitDialogs;
  };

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

/**
 * The room's orders that can be queued, each by its activity. A Vast
 * room has no Enlarge, which dnd5e refuses, as on its card.
 */
export function queueableActivities(
  facility: FacilityItem,
): readonly { readonly activityId: string; readonly order: string }[] {
  const activities = activitiesOf(facility);
  if (!activities) return [];
  const vast = (facility.system as { size?: unknown }).size === "vast";
  return [...activities.values()]
    .filter(queueable)
    .filter((a) => !(vast && a.order === "enlarge"))
    .map((a) => ({ activityId: a.id, order: a.order }));
}

const orderName = (order: string, port: FoundryPort): string =>
  port.localize(`DND5E.FACILITY.Orders.${order}.inf`);

/** "Craft: Longsword", or the order's name alone, cut to a readable length. */
function named(order: string, more: string, port: FoundryPort): string {
  const label = more
    ? `${orderName(order, port)}: ${more}`
    : orderName(order, port);
  return label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL - 1)}…` : label;
}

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
  return named(order, details(order, config, port), port);
}

/** What a queued asked order shows: its topic, hunt, creature or whom. */
function noteLabel(
  order: string,
  note: ResearchNote,
  port: FoundryPort,
): string {
  return named(order, noteText(note, port), port);
}

function noteText(note: ResearchNote, port: FoundryPort): string {
  if (note.kind === "lore") return note.topic;
  if (note.kind === "trinket")
    return port.localize(`${MODULE_ID}.research.kind.trinket`);
  if (note.kind === "news") return note.who;
  if (note.kind === "travel") return note.destination;
  return note.kind === "watch" ? note.person : note.creature;
}

/** What a queued recruit shows: the creature, a lieutenant or soldiers. */
function recruitLabel(recruit: QueuedRecruit, port: FoundryPort): string {
  const more =
    recruit.kind === "creature"
      ? recruit.name
      : recruit.kind === "lieutenant"
        ? port.localize(`${T}.recruit.lieutenant`)
        : port.localize(
            `${T}.recruit.${recruit.mounted ? "mounted" : "soldiers"}`,
            { count: String(recruit.count) },
          );
  return named("recruit", more, port);
}

/** The note for an asked order queued at the room; null when closed. */
async function askQueuedNote(
  facility: FacilityItem,
  order: string,
  ask: () => Promise<OutcomeAsk>,
  port: FoundryPort,
): Promise<ResearchNote | null> {
  const kind = roomKind(facility);
  const kinds = questionKinds(kind, order);
  const note = await (
    await ask()
  ).askNote({ room: facility.name, kinds }, port);
  return note && questionFits(kind, order, note) ? note : null;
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

/** What the queued order holds, from the note or dnd5e's dialog. */
type Chosen = Pick<
  QueuedOrder,
  "order" | "config" | "label" | "note" | "garden" | "recruit"
>;

/** A Garden's Change asks its new type; 21 days, no gold (M6 part 4). */
async function chooseGarden(
  facility: FacilityItem,
  order: string,
  ask: () => Promise<OutcomeAsk>,
  port: FoundryPort,
): Promise<Chosen | QueueOutcome> {
  const picked = readGardenChange(
    await (await ask()).askGarden(gardenQuestion(facility), port),
  );
  if (!picked) return "cancelled";
  const config: OrderConfig = { costs: { days: CHANGE_DAYS, gold: 0 } };
  const label = named(order, gardenLabel(picked, port), port);
  return { order, config, label, garden: picked };
}

/**
 * Research at a lore room, or the Noble Residence's Recruit, asks its
 * note; the order's days, no gold.
 */
async function chooseResearch(
  facility: FacilityItem,
  order: string,
  ask: () => Promise<OutcomeAsk>,
  port: FoundryPort,
): Promise<Chosen | QueueOutcome> {
  const note = await askQueuedNote(facility, order, ask, port);
  if (!note) return "cancelled";
  const days = questionDays(roomKind(facility), order, port.turnDays());
  const config: OrderConfig = { costs: { days, gold: 0 } };
  return { order, config, label: noteLabel(order, note, port), note };
}

/**
 * A creature room's creature or the War Room's troops, asked in the
 * pickers' dialogs once the running recruit and those queued have come,
 * at the room's own price: a construct's list, the Grove free.
 */
async function askQueuedRecruit(
  character: ActorDocument,
  facility: FacilityItem,
  dialogs: RecruitDialogs,
  port: FoundryPort,
): Promise<Chosen | QueueOutcome> {
  const queued = roomOf(readPlan(character).plan, facility.id).queue;
  const ahead = recruitsAhead([
    recruitOf(facility, port),
    ...queued.map((o) => o.recruit),
  ]);
  const recruit = await chooseRecruit(facility, { ...dialogs, port }, ahead);
  if (!recruit) return "cancelled";
  const costs = recruitCosts(roomKind(facility), recruit, port.turnDays());
  const config = { costs };
  const label = recruitLabel(recruit, port);
  return { order: "recruit", config, label, recruit };
}

/** Rooms whose recruit dialogs are open, so a double click asks once. */
const choosing = new Set<string>();

async function chooseQueuedRecruit(
  character: ActorDocument,
  facility: FacilityItem,
  dialogs: RecruitDialogs,
  port: FoundryPort,
): Promise<Chosen | QueueOutcome> {
  // Both would count from the same plan, and could overfill the room.
  if (choosing.has(facility.uuid)) return "cancelled";
  choosing.add(facility.uuid);
  try {
    return await askQueuedRecruit(character, facility, dialogs, port);
  } finally {
    choosing.delete(facility.uuid);
  }
}

/** The pickers' dialogs, with the list the Construct Forge asks. */
const withList = (dialogs: RecruitDialogs, deps: QueueDeps): RecruitDialogs =>
  deps.outcomeAsk ? { ...dialogs, outcomeAsk: deps.outcomeAsk } : dialogs;

async function choose(
  character: ActorDocument,
  facility: FacilityItem,
  activity: ActivityLike & { order: string },
  base: UsageDialogClass,
  deps: QueueDeps,
): Promise<Chosen | QueueOutcome> {
  const { order } = activity;
  // A room settling after a move asks nothing (docs/PLAN.md 13, item 347).
  const settles = flag(facility, FLAG.unsettled) === true;
  if (choosesRecruit(roomKind(facility), order))
    return deps.recruitDialogs
      ? chooseQueuedRecruit(
          character,
          facility,
          withList(deps.recruitDialogs, deps),
          deps.port,
        )
      : "not-an-order";
  if (deps.outcomeAsk && asksQuestion(roomKind(facility), order) && !settles)
    return chooseResearch(facility, order, deps.outcomeAsk, deps.port);
  if (deps.outcomeAsk && changesGarden(facility, order))
    return chooseGarden(facility, order, deps.outcomeAsk, deps.port);
  const raw = await askDialog(base, activity, deps.port);
  if (raw === undefined) return "cancelled";
  const config = cleanOrderConfig(raw);
  if (!config) return "invalid";
  if (!capsAllow(facility, order, config.craft?.item, deps)) return "refused";
  return { order, config, label: orderLabel(order, config, deps.port) };
}

/**
 * Opens dnd5e's own order dialog for the room (or, for research at a lore
 * room, a Garden's Change or a Menagerie's or War Room's recruit, the
 * module's question) and saves the choice to the week plan
 * instead of issuing it: no chat card, no progress, no cost. dnd5e's own
 * checks on issuing (the same order running, a room shut down) don't
 * apply to a plan; the crafting limits do.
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
  const chosen = await choose(character, facility, activity, base, deps);
  if (typeof chosen === "string") return chosen;
  const entry: QueuedOrder = {
    id: deps.port.randomId(),
    activityId,
    ...chosen,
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
