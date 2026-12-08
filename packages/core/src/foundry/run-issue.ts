import { applyGardenChange, changesGarden } from "./garden-ask.ts";
import { MODULE_ID } from "../constants.ts";
import { choosesRecruit } from "../domain/recruit.ts";
import { asksNote } from "../domain/research.ts";
import { noteUpdate } from "./research-note.ts";
import { decideOnIssue, effectiveTiming } from "../domain/payment.ts";
import {
  choicesFor,
  givesOrders,
  type Availability,
  type StopChoice,
  type StopReason,
} from "../domain/run.ts";
import {
  removeOrder,
  takeNext,
  type QueuedOrder,
} from "../domain/week-plan.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { FLAG } from "./flags.ts";
import { markReplay } from "./orders.ts";
import { availableCopper, pursesFor } from "./payments.ts";
import type { FoundryPort } from "./port.ts";
import { roomHold } from "./room-store.ts";
import { useWithChoice } from "./recruit-issue.ts";
import { useRecruit } from "./run-recruit.ts";
import type { TurnDeps } from "./turn-engine.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";
import { editPlan, readPlan } from "./week-plan-store.ts";
import { roomKind } from "../domain/room-kind.ts";

export interface RunOwner {
  readonly character: ActorDocument;
  readonly availability: Availability;
}

/** What the GM is asked when a run stops at an order. */
export interface StopInfo {
  readonly reason: StopReason;
  readonly week: number;
  readonly character: string;
  readonly room: string;
  readonly label: string;
  readonly costGp: number;
  readonly choices: readonly StopChoice[];
}

export interface IssueDeps extends TurnDeps {
  readonly ask: (stop: StopInfo) => Promise<StopChoice>;
  /** Resolves once the room's issued order has its cost settled. */
  readonly settled: (facilityUuid: string) => Promise<void>;
}

export interface OwnerIssue {
  /** "Smithy: Craft: Longsword", for each order issued. */
  readonly issued: readonly string[];
  /** Orders skipped or removed at a stop. */
  readonly notes: readonly string[];
  /** The GM stopped the run. */
  readonly stop: boolean;
}

const T = `${MODULE_ID}.run`;
const NOTHING: OwnerIssue = Object.freeze({
  issued: [],
  notes: [],
  stop: false,
});

/** No order running, and nothing holding the room: it can take one. */
export function roomIsFree(facility: FacilityItem, port: FoundryPort): boolean {
  if (facility.system.progress.max || facility.system.disabled) return false;
  const hold = roomHold(facility, port);
  return !hold.awaitingPayment && hold.locked === undefined;
}

interface Replayable {
  readonly order?: string;
  use(usage: object, dialog: object, message: object): Promise<unknown>;
}

function activityOf(
  facility: FacilityItem,
  id: string,
): Replayable | undefined {
  const { activities } = facility.system as {
    activities?: { get(id: string): Partial<Replayable> | undefined };
  };
  const activity = activities?.get(id);
  return typeof activity?.use === "function"
    ? (activity as Replayable)
    : undefined;
}

/**
 * Why the run must ask before this order, if it must: the module would
 * make it wait for its cost, because nobody can pay or because the GM
 * decides each cost (setting).
 */
function waitReason(
  character: ActorDocument,
  entry: QueuedOrder,
  deps: IssueDeps,
): StopReason | undefined {
  const settings = deps.settings();
  const bastion = findBastionActor(character, deps.port);
  const purses = pursesFor(character, bastion, settings.awayPaysFromPurse);
  const timing = effectiveTiming(settings.paymentTiming, entry.order);
  const decision = decideOnIssue({
    costGp: entry.config.costs.gold,
    timing,
    availableCopper: availableCopper(purses),
  });
  if (decision !== "await") return undefined;
  return timing === "gm" ? "approval" : "unaffordable";
}

/**
 * Issues the saved order as dnd5e's own use, without its dialog: the
 * module's turn, limit and payment hooks run as for any order.
 */
async function replay(
  facility: FacilityItem,
  entry: QueuedOrder,
  deps: IssueDeps,
): Promise<boolean> {
  const activity = activityOf(facility, entry.activityId);
  // A stale or forged entry for another order isn't this room's to issue.
  if (activity?.order !== entry.order) return false;
  // dnd5e changes the usage config it's given: a copy keeps the plan intact.
  const usage = structuredClone({ ...entry.config, consume: false });
  // Research at a lore room carries the note asked when it was queued.
  if (asksNote(roomKind(facility), entry.order))
    await facility.update(noteUpdate(entry.note));
  const use = () => activity.use(usage, { configure: false }, {});
  // A queued creature or troops are checked now and passed the picker.
  const picked = choosesRecruit(roomKind(facility), entry.order);
  // A planned order's numbers came from the owner: the rules price it.
  const garden = changesGarden(facility, entry.order) ? entry.garden : null;
  const unmark = markReplay(facility.uuid);
  try {
    const used = picked
      ? await useRecruit(facility, entry.recruit, use, deps.port)
      : garden
        ? // Marked while issued, so the GM's record sees the types before.
          await useWithChoice(facility, FLAG.gardenChange, garden, use)
        : await use();
    if (!used) return false;
  } finally {
    unmark();
  }
  // A Garden's queued Change takes its new type once issued (M6 part 4).
  if (garden) await applyGardenChange(facility, garden);
  await deps.settled(facility.uuid);
  return true;
}

type Attempt = "issued" | StopReason;

async function attempt(
  owner: RunOwner,
  facility: FacilityItem,
  entry: QueuedOrder,
  allowWait: boolean,
  deps: IssueDeps,
): Promise<Attempt> {
  const reason = allowWait
    ? undefined
    : waitReason(owner.character, entry, deps);
  if (reason) return reason;
  if (!(await replay(facility, entry, deps))) return "refused";
  const isOneOff =
    readPlan(owner.character).plan[facility.id]?.repeat?.id !== entry.id;
  if (isOneOff)
    await editPlan(
      owner.character,
      facility.id,
      (p) => removeOrder(p, facility.id, entry.id),
      deps,
    );
  return "issued";
}

const describe = (
  key: string,
  facility: FacilityItem,
  entry: QueuedOrder,
  deps: IssueDeps,
): string =>
  deps.port.localize(`${T}.${key}`, {
    room: facility.name,
    label: entry.label,
  });

/** The room's next queued orders until one goes out or the GM says otherwise. */
async function issueRoom(
  owner: RunOwner,
  facility: FacilityItem,
  week: number,
  deps: IssueDeps,
): Promise<OwnerIssue> {
  let notes: readonly string[] = [];
  let allowWait = false;
  for (;;) {
    const entry = takeNext(readPlan(owner.character).plan, facility.id)?.entry;
    if (!entry) return { issued: [], notes, stop: false };
    const result = await attempt(owner, facility, entry, allowWait, deps);
    if (result === "issued")
      return {
        issued: [describe("issued", facility, entry, deps)],
        notes,
        stop: false,
      };
    const choice = await deps.ask({
      reason: result,
      week,
      character: owner.character.name,
      room: facility.name,
      label: entry.label,
      costGp: entry.config.costs.gold,
      choices: choicesFor(result),
    });
    allowWait = choice === "await";
    if (choice === "stop") return { issued: [], notes, stop: true };
    if (choice === "skip")
      return {
        issued: [],
        notes: [...notes, describe("note.skipped", facility, entry, deps)],
        stop: false,
      };
    if (choice === "remove") {
      await editPlan(
        owner.character,
        facility.id,
        (p) => removeOrder(p, facility.id, entry.id),
        deps,
      );
      notes = [...notes, describe("note.removed", facility, entry, deps)];
    }
  }
}

/** Every free room of an owner who gives orders takes its next queued order. */
export async function issueOwner(
  owner: RunOwner,
  week: number,
  deps: IssueDeps,
): Promise<OwnerIssue> {
  if (!givesOrders(owner.availability)) return NOTHING;
  let total: OwnerIssue = NOTHING;
  for (const item of owner.character.items.filter(isFacility)) {
    const facility = item as FacilityItem;
    if (!roomIsFree(facility, deps.port)) continue;
    const room = await issueRoom(owner, facility, week, deps);
    total = {
      issued: [...total.issued, ...room.issued],
      notes: [...total.notes, ...room.notes],
      stop: room.stop,
    };
    if (room.stop) break;
  }
  return total;
}
