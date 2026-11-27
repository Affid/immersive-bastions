import { MODULE_ID } from "../constants.ts";
import {
  checkCraftCaps,
  refuses,
  type CapsFinding,
  type MagicCategory,
} from "../domain/caps.ts";
import { orderVeto } from "../domain/gate.ts";
import { createEntry } from "../domain/ledger.ts";
import {
  decideOnIssue,
  effectiveTiming,
  type IssueDecision,
} from "../domain/payment.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { candidateFrom } from "./candidate.ts";
import type { CategoryItem } from "./categories.ts";
import type { HookBus } from "./completions.ts";
import { FLAG, isAwaitingPayment, readLockedBatch } from "./flags.ts";
import {
  availableCopper,
  ownCoinsAllowed,
  payEntry,
  pursesFor,
  type PaymentDeps,
} from "./payments.ts";
import {
  isFacility,
  type ActorDocument,
  type FacilityItem,
  type ItemDocument,
} from "./types.ts";

/** dnd5e's order activity, as the hooks receive it. */
export interface OrderActivity {
  readonly type: string;
  readonly order?: string;
  /** A clone of the facility, made by `use()`; its parent is the real actor. */
  readonly item: ItemDocument;
}

export interface OrderUsage {
  readonly costs?: { readonly gold?: number; readonly days?: number };
  readonly craft?: { readonly item?: string | null };
}

export interface MessageConfig {
  data: { flags?: Record<string, unknown> };
}

export interface OrderDeps extends PaymentDeps {
  readonly categoryOf: (item: CategoryItem) => MagicCategory | undefined;
  readonly onError: (error: unknown) => void;
}

interface Issue {
  readonly id: string;
  readonly decision: Exclude<IssueDecision, "free">;
  readonly costGp: number;
  readonly order: string;
}

const T = `${MODULE_ID}.orders`;

/** The real facility behind an order activity's item clone. */
export function facilityOf(activity: OrderActivity): FacilityItem | undefined {
  if (activity.type !== "order") return undefined;
  const real = activity.item.parent?.items.get(activity.item.id);
  return isFacility(real) ? real : undefined;
}

function describeFinding(finding: CapsFinding, deps: CapsDeps): string {
  const data: Record<string, string> = Object.fromEntries(
    Object.entries(finding)
      .filter(([key]) => key !== "code")
      .map(([key, value]) => [
        key,
        Array.isArray(value) ? value.join(", ") : String(value),
      ]),
  );
  return deps.port.localize(`${MODULE_ID}.caps.${finding.code}`, data);
}

export type CapsDeps = Pick<OrderDeps, "port" | "settings" | "categoryOf">;

/**
 * Refuses a craft order the DMG doesn't allow, with a notice saying why;
 * true when it may go on. Also checks orders queued for later.
 */
export function capsAllow(
  facility: FacilityItem,
  order: string | undefined,
  craftItem: string | null | undefined,
  deps: CapsDeps,
): boolean {
  const uuid = craftItem;
  if (order !== "craft" || !uuid || !deps.settings().enforceCaps) return true;
  const candidate = candidateFrom(
    deps.port.fromUuidSync(uuid),
    deps.categoryOf,
  );
  if (!candidate) {
    // Fail closed: an item the limits can't read could be anything.
    deps.port.notify(
      "warn",
      deps.port.localize(`${MODULE_ID}.caps.unreadable`),
    );
    return false;
  }
  const owner = facility.parent;
  const findings = checkCraftCaps(candidate, {
    facility: facility.system.type.subtype,
    ownerLevel: owner?.system.details?.level ?? 0,
  });
  for (const finding of findings)
    deps.port.notify(
      finding.code === "owner-crafts" ? "info" : "warn",
      describeFinding(finding, deps),
    );
  return !refuses(findings);
}

async function recordIssue(
  character: ActorDocument,
  facility: FacilityItem,
  issue: Issue,
  deps: OrderDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) {
    deps.port.notify("warn", deps.port.localize(`${T}.noBastion`));
    return;
  }
  const entry = createEntry({
    id: issue.id,
    facilityId: facility.id,
    source: "order",
    order: issue.order,
    amountGp: issue.costGp,
    status: issue.decision === "defer" ? "locked" : "awaiting",
    createdAt: deps.port.worldTime(),
  });
  await bastion.setFlag(MODULE_ID, `${FLAG.ledger}.${entry.id}`, entry);
  if (issue.decision === "defer") return;
  // Freeze the room first: if paying fails, the order still waits.
  await facility.setFlag(MODULE_ID, FLAG.awaitingPayment, true);
  if (
    issue.decision === "pay" &&
    (await payEntry(character, entry.id, deps)) === "settled"
  )
    return;
  deps.port.notify(
    "info",
    deps.port.localize(awaitingKey(bastion, deps), {
      facility: facility.name,
      gold: String(issue.costGp),
    }),
  );
}

/** Why the room waits: say so when the owner's coins were left out. */
function awaitingKey(bastion: ActorDocument, deps: OrderDeps): string {
  const { paymentTiming, awayPaysFromPurse } = deps.settings();
  const purseOnly =
    paymentTiming !== "gm" && !ownCoinsAllowed(bastion, awayPaysFromPurse);
  return `${T}.${purseOnly ? "awaitingPaymentAway" : "awaitingPayment"}`;
}

type Listener = (...args: never[]) => unknown;

/** Refuses an order the room can't take (awaiting payment, locked results). */
function vetoListener(deps: OrderDeps): Listener {
  return (activity: OrderActivity) => {
    const facility = facilityOf(activity);
    if (!facility) return undefined;
    const veto = orderVeto({
      awaitingPayment: isAwaitingPayment(facility),
      lockedBatch: readLockedBatch(facility) !== undefined,
    });
    if (!veto) return undefined;
    deps.port.notify(
      "warn",
      deps.port.localize(`${T}.veto.${veto}`, { facility: facility.name }),
    );
    return false;
  };
}

/** Checks the crafting limits and decides what happens to the cost. */
function consumptionListener(
  deps: OrderDeps,
  issues: Map<string, Issue>,
): Listener {
  return (
    activity: OrderActivity,
    usage: OrderUsage,
    message: MessageConfig,
  ) => {
    const facility = facilityOf(activity);
    const character = facility?.parent;
    if (!facility || !character || !activity.order) return undefined;
    issues.delete(facility.uuid);
    if (!capsAllow(facility, activity.order, usage.craft?.item, deps))
      return false;
    const bastion = findBastionActor(character, deps.port);
    const costGp = Math.max(0, Math.floor(usage.costs?.gold ?? 0));
    const decision = decideOnIssue({
      costGp,
      timing: effectiveTiming(deps.settings().paymentTiming, activity.order),
      availableCopper: availableCopper(
        pursesFor(character, bastion, deps.settings().awayPaysFromPurse),
      ),
    });
    if (decision === "free") return undefined;
    if (!bastion) {
      // Fail closed: without its bastion actor the cost can't be tracked.
      deps.port.notify("warn", deps.port.localize(`${T}.noBastion`));
      return false;
    }
    const issue: Issue = {
      id: deps.port.randomId(),
      decision,
      costGp,
      order: activity.order,
    };
    issues.set(facility.uuid, issue);
    message.data.flags = {
      ...message.data.flags,
      [MODULE_ID]: { [FLAG.ledgerId]: issue.id },
    };
    return undefined;
  };
}

/** Each room's last cost still being recorded and paid, by facility uuid. */
const settling = new Map<string, Promise<void>>();

/**
 * Resolves once the room's last issued order has its cost recorded and
 * paid (or waiting), so a run checks the next order against what's left.
 */
export function orderSettled(facilityUuid: string): Promise<void> {
  return settling.get(facilityUuid) ?? Promise.resolve();
}

/** Records the cost in the ledger once the order is saved, and settles it. */
function postUseListener(
  deps: OrderDeps,
  issues: Map<string, Issue>,
): Listener {
  return (activity: OrderActivity) => {
    const facility = facilityOf(activity);
    const issue = facility ? issues.get(facility.uuid) : undefined;
    if (!facility?.parent || !issue) return;
    issues.delete(facility.uuid);
    const done = recordIssue(facility.parent, facility, issue, deps)
      .catch(deps.onError)
      .finally(() => {
        if (settling.get(facility.uuid) === done)
          settling.delete(facility.uuid);
      });
    settling.set(facility.uuid, done);
  };
}

/**
 * Hooks on dnd5e's activity pipeline, which every sheet goes through:
 * refuse orders the room can't take, check the crafting limits once the
 * dialog has picked the item, and settle the cost after the order is
 * saved.
 */
export function installOrderHooks(hooks: HookBus, deps: OrderDeps): void {
  const issues = new Map<string, Issue>();
  hooks.on("dnd5e.preUseActivity", vetoListener(deps));
  hooks.on("dnd5e.preActivityConsumption", consumptionListener(deps, issues));
  hooks.on("dnd5e.postUseActivity", postUseListener(deps, issues));
}
