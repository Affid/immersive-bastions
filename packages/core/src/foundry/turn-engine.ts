import { MODULE_ID } from "../constants.ts";
import {
  afterOrder,
  chooseMaintain,
  closeTurn,
  orderRefusal,
  type OrderRefusal,
  type Presence,
} from "../domain/turn-mode.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import type { GmStateStore } from "./gm-state.ts";
import { flag, FLAG, readPresence, readTurnRecord } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { OrderActivity } from "./orders.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { FoundryPort } from "./port.ts";
import type { Serializer } from "./serial.ts";
import type { ModuleSettings } from "./settings.ts";
import { isFacility, type ActorDocument } from "./types.ts";

export interface TurnDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  readonly onError: (error: unknown) => void;
  /** Rolls and applies the character's Bastion Events (GM's client). */
  readonly rollEvent: (character: ActorDocument) => Promise<unknown>;
  /** What only the GM decides: the turn count, events rolled, absence. */
  readonly gm: GmStateStore;
  /** Runs one bastion's turn work one step at a time. */
  readonly serial: Serializer;
  readonly isGM: () => boolean;
  readonly canManage: (character: ActorDocument) => boolean;
  /** Whether a given user may act for the character: an owner or a GM. */
  readonly canUserManage: (userId: string, character: ActorDocument) => boolean;
  /** The character's owners and the GMs, for whispers. */
  readonly recipients: (character: ActorDocument) => readonly string[];
  /** Asks the active GM's client to run an action (gm-request.ts). */
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
}

const T = `${MODULE_ID}.turns`;

/** Presence: the owner's flags, with out of commission from the GM's state. */
export function presenceOf(
  bastion: ActorDocument,
  deps: Pick<TurnDeps, "gm">,
): Presence {
  return {
    ...readPresence(bastion),
    outOfCommission: deps.gm.get(bastion.id).outOfCommission,
  };
}

export function turnRefusal(
  character: ActorDocument,
  deps: TurnDeps,
): OrderRefusal | undefined {
  const bastion = findBastionActor(character, deps.port);
  return bastion
    ? orderRefusal(readTurnRecord(bastion), presenceOf(bastion, deps))
    : undefined;
}

/**
 * Rolls the event of the GM's current turn once: the GM's state, which
 * players can't write, remembers the turn it was rolled for.
 */
async function rollOnce(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: TurnDeps,
): Promise<void> {
  const state = deps.gm.get(bastion.id);
  if (state.rolledFor === state.turn) return;
  await deps.gm.update(bastion.id, { rolledFor: state.turn });
  await deps.rollEvent(character).catch(deps.onError);
}

export type MaintainOutcome =
  "maintained" | "orders-given" | "no-bastion" | "forbidden" | OrderRefusal;

/** The owner issues Maintain for this turn; its event is rolled at once. */
export function maintain(
  character: ActorDocument,
  deps: TurnDeps,
): Promise<MaintainOutcome> {
  if (!deps.canManage(character)) return Promise.resolve("forbidden");
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return Promise.resolve("no-bastion");
  return deps.serial(bastion.id, async () => {
    const record = readTurnRecord(bastion);
    if (record.mode === "orders") return "orders-given";
    const refusal = orderRefusal(record, presenceOf(bastion, deps));
    if (refusal && refusal !== "maintain") return refusal;
    const chosen = chooseMaintain(record);
    await bastion.setFlag(MODULE_ID, FLAG.turnRecord, chosen.record);
    if (!chosen.rollEvent) return "maintained";
    if (deps.port.isActiveGM()) await rollOnce(character, bastion, deps);
    else await bastion.setFlag(MODULE_ID, FLAG.eventPending, true);
    return "maintained";
  });
}

/** Changes where the owner is; only a GM changes out of commission. */
export async function setPresence(
  character: ActorDocument,
  patch: Partial<Presence>,
  deps: TurnDeps,
): Promise<boolean> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion || !deps.canManage(character)) return false;
  // Refuse before writing anything: out of commission is the GM's alone.
  if (typeof patch.outOfCommission === "boolean" && !deps.isGM()) return false;
  for (const key of ["away", "canCommunicate"] as const)
    if (typeof patch[key] === "boolean")
      await bastion.setFlag(MODULE_ID, `${FLAG.presence}.${key}`, patch[key]);
  if (typeof patch.outOfCommission === "boolean") {
    if (!deps.isGM()) return false;
    await deps.gm.update(bastion.id, {
      outOfCommission: patch.outOfCommission,
    });
  }
  return true;
}

/** GM only: whether the bastion is completely enclosed by walls. */
export async function setWalled(
  character: ActorDocument,
  walled: boolean,
  deps: TurnDeps,
): Promise<boolean> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion || !deps.isGM()) return false;
  await deps.gm.update(bastion.id, { walled });
  return true;
}

async function warnNeglect(
  character: ActorDocument,
  bastion: ActorDocument,
  state: "warn" | "abandon",
  deps: TurnDeps,
): Promise<void> {
  if (deps.gm.get(bastion.id).abandoned) return;
  const text = deps.port.localize(`${T}.neglect.${state}`, {
    name: character.name,
  });
  await deps.port.createChatMessage({
    content: `<p>${escapeHtml(text)}</p>`,
    whisper: [...deps.recipients(character)],
    speaker: { alias: character.name },
  });
  if (state === "abandon")
    await deps.gm.update(bastion.id, { abandoned: true });
}

/**
 * At a turn boundary (active GM): Maintain and its event, neglect, reset.
 * The neglect count lives in the GM's state, so an owner can't reset it.
 */
export async function closeBastionTurn(
  character: ActorDocument,
  deps: TurnDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  await deps.serial(bastion.id, async () => {
    const settings = deps.settings();
    const gm = deps.gm.get(bastion.id);
    const closed = closeTurn(
      { ...readTurnRecord(bastion), idleTurns: gm.idleTurns },
      presenceOf(bastion, deps),
      {
        autoMaintain: settings.autoMaintain,
        rollOnAutoMaintain: settings.rollOnAutoMaintain,
        neglect: settings.neglect,
        ownerLevel: character.system.details?.level ?? 1,
      },
    );
    if (closed.neglect !== "none")
      await warnNeglect(character, bastion, closed.neglect, deps);
    if (closed.rollEvent && !deps.gm.get(bastion.id).abandoned)
      await rollOnce(character, bastion, deps);
    await bastion.setFlag(MODULE_ID, FLAG.turnRecord, closed.next);
    await deps.gm.update(bastion.id, {
      turn: deps.gm.get(bastion.id).turn + 1,
      idleTurns: closed.next.idleTurns,
      // Back in commission: the bastion is staffed again.
      ...(closed.next.idleTurns === 0 ? { abandoned: false } : {}),
    });
  });
}

function orderOwner(activity: OrderActivity): ActorDocument | undefined {
  if (activity.type !== "order") return undefined;
  const facility = activity.item.parent?.items.get(activity.item.id);
  return isFacility(facility) ? (facility.parent ?? undefined) : undefined;
}

/**
 * A player's request for an event, checked from both sides on the
 * active GM's client: the bastion and the character point at each other,
 * and the requesting user may act for the character.
 */
function requestedCharacter(
  actor: ActorDocument,
  userId: string,
  deps: TurnDeps,
): ActorDocument | undefined {
  const ownerUuid = flag(actor, FLAG.owner);
  const found =
    typeof ownerUuid === "string"
      ? deps.port.fromUuidSync(ownerUuid)
      : undefined;
  const character = found as ActorDocument | undefined;
  if (character?.type !== "character") return undefined;
  if (findBastionActor(character, deps.port)?.id !== actor.id) return undefined;
  return deps.canUserManage(userId, character) ? character : undefined;
}

/** On the active GM's client at startup: events asked for while away. */
export async function sweepPendingEvents(
  characters: readonly ActorDocument[],
  deps: TurnDeps,
): Promise<void> {
  for (const character of characters) {
    const bastion = findBastionActor(character, deps.port);
    if (!bastion || flag(bastion, FLAG.eventPending) !== true) continue;
    await bastion.unsetFlag(MODULE_ID, FLAG.eventPending);
    await deps.serial(bastion.id, () => rollOnce(character, bastion, deps));
  }
}

interface Changes {
  flags?: Record<string, { eventPending?: unknown } | undefined>;
}

function listenForRequests(hooks: HookBus, deps: TurnDeps): void {
  const inFlight = new Set<string>();
  hooks.on(
    "updateActor",
    (
      actor: ActorDocument,
      changes: Changes,
      _options: unknown,
      userId: string,
    ) => {
      if (
        !deps.port.isActiveGM() ||
        changes.flags?.[MODULE_ID]?.eventPending !== true
      )
        return;
      if (inFlight.has(actor.id)) return;
      inFlight.add(actor.id);
      const character = requestedCharacter(actor, userId, deps);
      actor
        .unsetFlag(MODULE_ID, FLAG.eventPending)
        .then(() =>
          character
            ? deps.serial(actor.id, () => rollOnce(character, actor, deps))
            : undefined,
        )
        .catch(deps.onError)
        .finally(() => inFlight.delete(actor.id));
    },
  );
}

/**
 * Orders are refused on a Maintain turn and while the owner can't reach
 * the bastion; an issued order makes it an Orders turn. Events asked for
 * on a player's client are rolled by the active GM's.
 */
export function installTurnEngine(hooks: HookBus, deps: TurnDeps): void {
  hooks.on("dnd5e.preUseActivity", (activity: OrderActivity) => {
    const character = orderOwner(activity);
    const refusal = character ? turnRefusal(character, deps) : undefined;
    if (!refusal) return undefined;
    deps.port.notify("warn", deps.port.localize(`${T}.refused.${refusal}`));
    return false;
  });

  hooks.on("dnd5e.postUseActivity", (activity: OrderActivity) => {
    const character = orderOwner(activity);
    const bastion = character
      ? findBastionActor(character, deps.port)
      : undefined;
    if (!bastion) return;
    deps
      .serial(bastion.id, async () => {
        const record = readTurnRecord(bastion);
        if (record.mode === "undecided")
          await bastion.setFlag(MODULE_ID, FLAG.turnRecord, afterOrder(record));
      })
      .catch(deps.onError);
  });

  listenForRequests(hooks, deps);
}
