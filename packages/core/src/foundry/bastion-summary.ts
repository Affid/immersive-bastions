import { gmAnswers } from "../domain/event-choices.ts";
import { openEntriesFor, type Ledger } from "../domain/ledger.ts";
import { EMPTY_COINS } from "../domain/money.ts";
import type { BastionState, StepFacility } from "../domain/next-steps.ts";
import { absentRefusal } from "../domain/turn-mode.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { readEventChoices } from "./event-choices-read.ts";
import { orderActivities } from "./facility-orders.ts";
import { readLedger, readTurn, readTurnRecord } from "./flags.ts";
import type { ForecastDeps } from "./forecast-read.ts";
import { refusedNow } from "./orders.ts";
import { holdOf, lockedOf } from "./room-store.ts";
import { facilityRoomState } from "./rooms.ts";
import { presenceOf } from "./turn-engine.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * A bastion read from its documents (docs/PLAN.md 8.9): each
 * facility's state, the bastion turn, the purse, open choices and where
 * the owner is. The chunks work out the next steps from it
 * (`domain/next-steps.ts`), so those rules stay out of the entry.
 */

/** The open entry a waiting room is held on, when it can be read. */
function owedOf(
  facility: FacilityItem,
  bastion: ActorDocument,
  ledger: Ledger,
  status: string,
): StepFacility["owed"] {
  const open = openEntriesFor(ledger, facility.id);
  const lockedId = lockedOf(bastion, facility.id)?.ledgerId;
  const entry =
    status === "locked"
      ? open.find((e) => e.id === lockedId && e.status === "locked")
      : open.find((e) => e.status === "awaiting" && e.source === "order");
  if (!entry) return undefined;
  return { entryId: entry.id, gp: entry.amountGp, order: entry.order ?? "" };
}

function stepFacility(
  facility: FacilityItem,
  bastion: ActorDocument | undefined,
  ledger: Ledger,
  deps: ForecastDeps,
): StepFacility {
  const state = facilityRoomState(facility, deps.port);
  const waits = state.status === "awaiting" || state.status === "locked";
  const owed =
    bastion && waits
      ? owedOf(facility, bastion, ledger, state.status)
      : undefined;
  const held = holdOf(bastion, facility.id) !== undefined;
  return {
    id: facility.id,
    name: facility.name,
    special: facility.system.type.value === "special",
    status: state.status,
    order: state.order,
    daysLeft: state.daysLeft,
    orders: orderActivities(facility).filter(
      (o) => !refusedNow(facility, o.order),
    ).length,
    ...(owed ? { owed } : {}),
    ...(held ? { held } : {}),
  };
}

/**
 * The character's facilities as next steps read them, special ones
 * first; without a bastion actor, nothing is owed or held.
 */
function readFacilities(
  character: ActorDocument,
  deps: ForecastDeps,
): readonly StepFacility[] {
  const bastion = findBastionActor(character, deps.port);
  const ledger = bastion ? readLedger(bastion) : {};
  return (character.items.filter(isFacility) as FacilityItem[])
    .map((f) => stepFacility(f, bastion, ledger, deps))
    .sort((a, b) => Number(b.special) - Number(a.special));
}

/** The character's bastion as next steps read it; none while it isn't set up. */
export function readBastionState(
  character: ActorDocument,
  deps: ForecastDeps,
): BastionState | undefined {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return undefined;
  const refusal = absentRefusal(presenceOf(bastion, deps));
  const choices = Object.values(readEventChoices(bastion)).filter(
    (choice) => !gmAnswers(choice.kind),
  ).length;
  return {
    facilities: readFacilities(character, deps),
    mode: readTurnRecord(bastion).mode,
    choices,
    ...(refusal ? { refusal } : {}),
    turn: readTurn(bastion).index + 1,
    purse: { ...EMPTY_COINS, ...bastion.system.currency },
  };
}
