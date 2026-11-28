import { COPPER_PER_GOLD, EMPTY_COINS, toCopper } from "../domain/money.ts";
import { ownCoinsUsable } from "../domain/payment.ts";
import {
  availabilityOf,
  presenceFor,
  previewOwner,
  type Availability,
  type OwnerPreview,
  type RoomPreviewInput,
} from "../domain/run.ts";
import { roomOf } from "../domain/week-plan.ts";
import { findBastionActor, hasFacilities } from "./bastion-actor.ts";
import type { FoundryPort } from "./port.ts";
import { roomHold } from "./room-store.ts";
import { presenceOf, type TurnDeps } from "./turn-engine.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";
import { readPlan } from "./week-plan-store.ts";

export type PreviewDeps = Pick<TurnDeps, "port" | "settings" | "gm">;

/**
 * Weeks before a room can take a queued order: what its running order
 * still needs, plus a week out of action. Null while it's held for
 * payment, which no turn ends by itself.
 */
export function busyWeeks(
  facility: FacilityItem,
  turnDays: number,
  port: FoundryPort,
): number | null {
  const hold = roomHold(facility, port);
  if (hold.awaitingPayment || hold.held || hold.locked) return null;
  const { value, max } = facility.system.progress;
  const running = max ? Math.ceil(Math.max(0, max - value) / turnDays) : 0;
  return running + (facility.system.disabled ? 1 : 0);
}

export interface RunOwnerRow {
  readonly character: ActorDocument;
  readonly uuid: string;
  readonly name: string;
  /** Where the owner is now, from the Bastion tab: the run's starting choice. */
  readonly availability: Availability;
}

/** Characters with a bastion, by name: the run's owners. */
export function runOwners(deps: PreviewDeps): readonly RunOwnerRow[] {
  return deps.port
    .characters()
    .filter(hasFacilities)
    .flatMap((character) => {
      const bastion = findBastionActor(character, deps.port);
      if (!bastion) return [];
      const availability = availabilityOf(presenceOf(bastion, deps));
      return [
        { character, uuid: character.uuid, name: character.name, availability },
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** What can pay for this owner's orders: the purse, and their coins unless away. */
function moneyGp(
  character: ActorDocument,
  bastion: ActorDocument,
  availability: Availability,
  deps: PreviewDeps,
): number {
  const purse = toCopper({ ...EMPTY_COINS, ...bastion.system.currency });
  const own = ownCoinsUsable(
    presenceFor(availability).away,
    deps.settings().awayPaysFromPurse,
  )
    ? toCopper({ ...EMPTY_COINS, ...character.system.currency })
    : 0;
  return Math.floor((purse + own) / COPPER_PER_GOLD);
}

/** The preview of one owner's run: which queued orders go out when, and the cost. */
export function ownerPreview(
  character: ActorDocument,
  availability: Availability,
  weeks: number,
  deps: PreviewDeps,
): OwnerPreview {
  const bastion = findBastionActor(character, deps.port);
  const turnDays = deps.port.turnDays();
  const plan = bastion ? readPlan(bastion).plan : {};
  const rooms: RoomPreviewInput[] = (
    character.items.filter(isFacility) as FacilityItem[]
  )
    .filter((f) => plan[f.id])
    .map((f) => ({
      name: f.name,
      busyWeeks: busyWeeks(f, turnDays, deps.port),
      room: roomOf(plan, f.id),
    }));
  return previewOwner(
    {
      availability,
      rooms,
      moneyGp: bastion ? moneyGp(character, bastion, availability, deps) : 0,
    },
    weeks,
    turnDays,
  );
}
