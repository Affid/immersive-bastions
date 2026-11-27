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
import { flag, FLAG, readPresence, readTurnRecord } from "./flags.ts";
import type { OrderActivity } from "./orders.ts";
import type { FoundryPort } from "./port.ts";
import type { ModuleSettings } from "./settings.ts";
import { isFacility, type ActorDocument } from "./types.ts";

export interface TurnDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  readonly onError: (error: unknown) => void;
  /** Rolls and applies the character's Bastion Events (GM's client). */
  readonly rollEvent: (character: ActorDocument) => Promise<unknown>;
}

const T = `${MODULE_ID}.turns`;

export function turnRefusal(
  character: ActorDocument,
  port: FoundryPort,
): OrderRefusal | undefined {
  const bastion = findBastionActor(character, port);
  return bastion
    ? orderRefusal(readTurnRecord(bastion), readPresence(bastion))
    : undefined;
}

/** Has the active GM's client roll the event, now or when it sees the flag. */
async function requestEvent(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: TurnDeps,
): Promise<void> {
  if (deps.port.isActiveGM()) await deps.rollEvent(character);
  else await bastion.setFlag(MODULE_ID, FLAG.eventPending, true);
}

export type MaintainOutcome = "maintained" | "orders-given" | "no-bastion";

/** The owner issues Maintain for this turn; its event is rolled at once. */
export async function maintain(
  character: ActorDocument,
  deps: TurnDeps,
): Promise<MaintainOutcome> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return "no-bastion";
  const record = readTurnRecord(bastion);
  if (record.mode === "orders") return "orders-given";
  const chosen = chooseMaintain(record);
  await bastion.setFlag(MODULE_ID, FLAG.turnRecord, chosen.record);
  if (chosen.rollEvent) await requestEvent(character, bastion, deps);
  return "maintained";
}

export async function setPresence(
  character: ActorDocument,
  presence: Presence,
  port: FoundryPort,
): Promise<boolean> {
  const bastion = findBastionActor(character, port);
  if (!bastion) return false;
  await bastion.setFlag(MODULE_ID, FLAG.presence, presence);
  return true;
}

/** At a turn boundary (active GM): Maintain and its event, neglect, reset. */
export async function closeBastionTurn(
  character: ActorDocument,
  deps: TurnDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  const settings = deps.settings();
  const closed = closeTurn(readTurnRecord(bastion), readPresence(bastion), {
    autoMaintain: settings.autoMaintain,
    rollOnAutoMaintain: settings.rollOnAutoMaintain,
    neglect: settings.neglect,
    ownerLevel: character.system.details?.level ?? 1,
  });
  await bastion.setFlag(MODULE_ID, FLAG.turnRecord, closed.next);
  if (closed.rollEvent) await deps.rollEvent(character);
  if (closed.neglect !== "none")
    deps.port.notify(
      "warn",
      deps.port.localize(`${T}.neglect.${closed.neglect}`, {
        name: character.name,
      }),
    );
}

function orderOwner(activity: OrderActivity): ActorDocument | undefined {
  if (activity.type !== "order") return undefined;
  const facility = activity.item.parent?.items.get(activity.item.id);
  return isFacility(facility) ? (facility.parent ?? undefined) : undefined;
}

/**
 * Orders are refused on a Maintain turn and while the owner can't reach
 * the bastion; an issued order makes it an Orders turn. Events asked for
 * on a player's client are rolled by the active GM's.
 */
export function installTurnEngine(hooks: HookBus, deps: TurnDeps): void {
  hooks.on("dnd5e.preUseActivity", (activity: OrderActivity) => {
    const character = orderOwner(activity);
    const refusal = character ? turnRefusal(character, deps.port) : undefined;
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
    const record = readTurnRecord(bastion);
    if (record.mode === "undecided")
      bastion
        .setFlag(MODULE_ID, FLAG.turnRecord, afterOrder(record))
        .catch(deps.onError);
  });

  hooks.on("updateActor", (actor: ActorDocument) => {
    if (!deps.port.isActiveGM() || flag(actor, FLAG.eventPending) !== true)
      return;
    const ownerUuid = flag(actor, FLAG.owner);
    const character =
      typeof ownerUuid === "string"
        ? deps.port.fromUuidSync(ownerUuid)
        : undefined;
    if (!character) return;
    actor
      .unsetFlag(MODULE_ID, FLAG.eventPending)
      .then(() => deps.rollEvent(character as ActorDocument))
      .catch(deps.onError);
  });
}
