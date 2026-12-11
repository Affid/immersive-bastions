import { MODULE_ID } from "../constants.ts";
import {
  checkCraftCaps,
  refuses,
  type CapsFinding,
  type MagicCategory,
} from "../domain/caps.ts";
import { orderVeto } from "../domain/gate.ts";
import { MAKES_ITEMS } from "../domain/room-order.ts";
import { GUILDHALL, readGuild } from "../domain/guild.ts";
import { bookDefenders } from "../domain/book-numbers.ts";
import { NECROPOLIS } from "../domain/faerun-rooms.ts";
import {
  isTravel,
  MANIFEST_ZONE,
  settlingOrder,
} from "../domain/khorvaire-rooms.ts";
import { candidateFrom } from "./candidate.ts";
import type { CategoryItem } from "./categories.ts";
import type { HookBus } from "./completions.ts";
import { flag, FLAG } from "./flags.ts";
import { RECORD_ACTION, type RecordResult } from "./gm-record.ts";
import { refusalText } from "./gm-refusal.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { PaymentDeps } from "./payments.ts";
import { refusalNotice, roomVerdict } from "./room-craft-check.ts";
import { roomHold } from "./room-store.ts";
import { isFacility, type FacilityItem, type ItemDocument } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";
import { goldText } from "./html.ts";
import { favorVeto } from "./outpost.ts";

/** dnd5e's order activity, as the hooks receive it. */
export interface OrderActivity {
  readonly type: string;
  readonly order?: string;
  /** A clone of the facility, made by `use()`; its parent is the real actor. */
  readonly item: ItemDocument;
}

export interface OrderUsage {
  readonly costs?: { readonly gold?: number; readonly days?: number };
  readonly craft?: {
    readonly item?: string | null;
    readonly buyBaseItem?: boolean;
  };
}

export interface MessageConfig {
  data: { flags?: Record<string, unknown> };
}

export interface OrderDeps extends PaymentDeps {
  readonly categoryOf: (item: CategoryItem) => MagicCategory | undefined;
  readonly onError: (error: unknown) => void;
  /** Asks the active GM's client to run an action (gm-request.ts). */
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly gmOnline: () => boolean;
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

/** The magic item limits on a craft (5.3); true when they allow it. */
function magicAllow(
  facility: FacilityItem,
  doc: unknown,
  deps: CapsDeps,
): boolean {
  const candidate = candidateFrom(doc, deps.categoryOf);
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
    facility: roomKind(facility),
    ownerLevel: owner?.system.details?.level ?? 0,
  });
  for (const finding of findings)
    deps.port.notify(
      finding.code === "owner-crafts" ? "info" : "warn",
      describeFinding(finding, deps),
    );
  return !refuses(findings);
}

/**
 * The room's own lists (M6 part 4): another tool's item is refused, one
 * no list knows goes on and waits for the GM.
 */
function roomAllows(
  facility: FacilityItem,
  order: string,
  doc: unknown,
  deps: CapsDeps,
): boolean {
  const verdict = roomVerdict(facility, order, doc, deps.settings());
  if (verdict.kind === "refused") {
    deps.port.notify(
      "warn",
      refusalNotice(verdict.reason, facility, deps.port),
    );
    return false;
  }
  if (verdict.kind === "unlisted")
    deps.port.notify(
      "info",
      deps.port.localize(`${MODULE_ID}.crafts.unlisted`, {
        facility: facility.name,
      }),
    );
  return true;
}

/**
 * Refuses a craft or harvest order the DMG doesn't allow, with a notice
 * saying why; true when it may go on. Also checks orders queued for later.
 */
export function capsAllow(
  facility: FacilityItem,
  order: string | undefined,
  craftItem: string | null | undefined,
  deps: CapsDeps,
): boolean {
  if (!order || !MAKES_ITEMS.has(order) || !craftItem) return true;
  if (!deps.settings().enforceCaps) return true;
  const doc = deps.port.fromUuidSync(craftItem);
  if (order === "craft" && !magicAllow(facility, doc, deps)) return false;
  return roomAllows(facility, order, doc, deps);
}

/** Orders that always cost something by the rules. */
const ALWAYS_COSTLY: ReadonlySet<string> = new Set([
  "craft",
  "build",
  "enlarge",
]);

function costly(order: string, usage: OrderUsage): boolean {
  return ALWAYS_COSTLY.has(order) || (usage.costs?.gold ?? 0) > 0;
}

/** Rooms a run is replaying a planned order in, on the GM's client. */
const replaying = new Set<string>();

/**
 * Marks the room's next order as a run's replay of a plan, which the GM's
 * client prices by the rules; the returned function clears the mark.
 */
export function markReplay(facilityUuid: string): () => void {
  replaying.add(facilityUuid);
  return () => {
    replaying.delete(facilityUuid);
  };
}

/** Whether a run is replaying a planned order in this room now. */
export function isReplaying(facilityUuid: string): boolean {
  return replaying.has(facilityUuid);
}

function isResult(value: unknown): value is RecordResult {
  return typeof value === "object" && value !== null && "status" in value;
}

/** What the player hears once the GM's client recorded the order. */
function tellRecorded(
  answer: GmAnswer,
  facility: FacilityItem,
  deps: OrderDeps,
): void {
  const { port } = deps;
  if (!answer.ok) {
    port.notify("warn", refusalText(answer.code, port, facility.name));
    return;
  }
  if (!isResult(answer.value)) return;
  const { corrected, status, costGp, days, purseOnly } = answer.value;
  const data = { facility: facility.name, gold: goldText(costGp) };
  if (corrected)
    port.notify(
      "info",
      port.localize(`${T}.corrected`, { ...data, days: String(days) }),
    );
  if (status === "awaiting")
    port.notify("info", port.localize(awaitingKey(purseOnly, deps), data));
}

/** Why the room waits: say so when the owner's coins were left out. */
function awaitingKey(purseOnly: boolean, deps: OrderDeps): string {
  const away = purseOnly && deps.settings().paymentTiming !== "gm";
  return `${T}.${away ? "awaitingPaymentAway" : "awaitingPayment"}`;
}

type Listener = (...args: never[]) => unknown;

/** Defenders and their places; a book room made without them, the book's. */
function defenderPlaces(facility: FacilityItem): {
  readonly count: number;
  readonly max: number;
} {
  const { value = [], max = null } = facility.system.defenders ?? {};
  return {
    count: value.length,
    max: max ?? bookDefenders(roomKind(facility)) ?? 0,
  };
}

/**
 * A recruit the room can't take: a Guildhall's is an assignment of its
 * guild, chosen first; a Necropolis's needs a free place.
 */
function recruitVeto(
  facility: FacilityItem,
  order?: string,
): string | undefined {
  if (order !== "recruit") return undefined;
  const kind = roomKind(facility);
  if (kind === GUILDHALL && !readGuild(flag(facility, FLAG.guild)))
    return "no-guild";
  const { count, max } = defenderPlaces(facility);
  return kind === NECROPOLIS && count >= max ? "necropolis-full" : undefined;
}

/**
 * A Manifest Zone's Empower waits for its plane. This and the travel
 * refusal are checked on the issuing client, in the `preUseActivity`
 * veto, as dnd5e's own order rules are; the GM's client records what was
 * issued.
 */
const zoneVeto = (facility: FacilityItem, order?: string) =>
  order === "empower" &&
  roomKind(facility) === MANIFEST_ZONE &&
  !flag(facility, FLAG.plane)
    ? "no-plane"
    : undefined;

/** A helm's running Travel. */
const travels = (item: ItemDocument): boolean =>
  isFacility(item) &&
  isTravel(roomKind(item), item.system.progress.order) &&
  (item.system.progress.max ?? 0) > 0;

/**
 * While the bastion travels, the Agency and the Zone wait
 * (docs/PLAN.md 13, item 347).
 */
function travelVeto(facility: FacilityItem, order?: string) {
  const stopped = settlingOrder(roomKind(facility));
  if (!stopped || stopped !== order) return undefined;
  const moving = facility.parent?.items.find(travels);
  return moving ? "travelling" : undefined;
}

/**
 * An order refused now for the room's own state, a Zone without its
 * plane or the bastion travelling: next steps don't suggest it.
 */
export const refusedNow = (facility: FacilityItem, order: string): boolean =>
  (zoneVeto(facility, order) ?? travelVeto(facility, order)) !== undefined;

/**
 * Refuses an order the room can't take (awaiting payment, locked
 * results, a Guildhall without its guild, a full Necropolis, a Zone
 * without its plane or while the bastion travels, a House Favor used
 * at the owner's renown).
 */
function vetoListener(deps: OrderDeps): Listener {
  return (activity: OrderActivity) => {
    const facility = facilityOf(activity);
    if (!facility) return undefined;
    const hold = roomHold(facility, deps.port);
    const veto =
      orderVeto({
        awaitingPayment: hold.awaitingPayment,
        lockedBatch: hold.locked !== undefined,
      }) ??
      recruitVeto(facility, activity.order) ??
      zoneVeto(facility, activity.order) ??
      travelVeto(facility, activity.order);
    if (!veto) return favorVeto(facility, activity.order, deps.port);
    const places = defenderPlaces(facility);
    deps.port.notify(
      "warn",
      deps.port.localize(`${T}.veto.${veto}`, {
        facility: facility.name,
        count: String(places.count),
        max: String(places.max),
      }),
    );
    return false;
  };
}

/**
 * Checks the crafting limits, refuses a costly order with no GM online
 * to record it, and keeps the one choice that changes the price.
 */
function consumptionListener(
  deps: OrderDeps,
  choices: Map<string, boolean>,
): Listener {
  return (activity: OrderActivity, usage: OrderUsage) => {
    const facility = facilityOf(activity);
    if (!facility?.parent || !activity.order) return undefined;
    if (!capsAllow(facility, activity.order, usage.craft?.item, deps))
      return false;
    if (!deps.gmOnline() && costly(activity.order, usage)) {
      deps.port.notify("warn", deps.port.localize(`${T}.needsGm`));
      return false;
    }
    choices.set(facility.uuid, usage.craft?.buyBaseItem === true);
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

interface UseResults {
  readonly message?: { readonly id?: string } | null;
}

/** Asks the GM's client to record the saved order, and tells the player. */
function postUseListener(
  deps: OrderDeps,
  choices: Map<string, boolean>,
): Listener {
  return (activity: OrderActivity, _usage: unknown, results?: UseResults) => {
    const facility = facilityOf(activity);
    const character = facility?.parent;
    if (!facility || !character) return;
    const buyBaseItem = choices.get(facility.uuid) ?? false;
    choices.delete(facility.uuid);
    const messageId = results?.message?.id;
    // A free order with no GM online has nothing to record now.
    if (!messageId || !deps.gmOnline()) return;
    const payload = {
      characterUuid: character.uuid,
      facilityId: facility.id,
      messageId,
      buyBaseItem,
      replay: replaying.has(facility.uuid),
    };
    const done = deps
      .askGm(RECORD_ACTION, payload)
      .then((answer) => {
        tellRecorded(answer, facility, deps);
      })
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
  const choices = new Map<string, boolean>();
  hooks.on("dnd5e.preUseActivity", vetoListener(deps));
  hooks.on("dnd5e.preActivityConsumption", consumptionListener(deps, choices));
  hooks.on("dnd5e.postUseActivity", postUseListener(deps, choices));
}
