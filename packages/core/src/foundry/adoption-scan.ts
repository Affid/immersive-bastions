import {
  guessGardenType,
  oldUnpaidCards,
  orderDefault,
  runningCard,
  staffRows,
  type AdoptRole,
  type OrderCard,
  type OrderChoice,
} from "../domain/adoption.ts";
import {
  gardenSlots,
  readGardenTypes,
  type GardenType,
} from "../domain/modes.ts";
import type { HoldReason } from "../domain/order-hold.ts";
import { readMetStaff } from "../domain/adopted-staff.ts";
import { GARDEN } from "../domain/room-crafts.ts";
import { orderCardsOf, type OwnsCharacter } from "./adoption-cards.ts";
import { placedActors, placedSlots } from "./adoption-staff.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { holdOf } from "./room-store.ts";
import {
  isFacility,
  type ActorDocument,
  type ChatMessageDocument,
  type FacilityItem,
} from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * What the adoption wizard shows (docs/PLAN.md 8.10): for each character
 * with a bastion, what still needs a GM's decision, with the defaults
 * the rules give. Read fresh on every drawing.
 */

export interface OrderRow {
  readonly facilityId: string;
  readonly room: string;
  readonly order: string;
  readonly item: string;
  readonly daysLeft: number;
  readonly rulesGp: number;
  readonly reason: HoldReason;
  /** dnd5e's card for the order, when there is one. */
  readonly card: { readonly gold: number; readonly paid: boolean } | null;
  readonly choice: OrderChoice;
}

export interface CardRow {
  readonly messageId: string;
  readonly room: string;
  readonly order: string;
  readonly gold: number;
}

/** Only staff the module can link are listed; the rest can't be decided. */
export interface StaffRowView {
  readonly uuid: string;
  readonly name: string;
  readonly role: AdoptRole;
  readonly rooms: readonly string[];
  /**
   * In the slots when the module first met the bastion, so dnd5e put it
   * there; only these start on Link, since a player can write any actor
   * into their own facility's slots.
   */
  readonly suggested: boolean;
}

export interface GardenRow {
  readonly facilityId: string;
  readonly room: string;
  readonly slots: number;
  readonly guess: GardenType | null;
}

export interface CharacterRows {
  readonly uuid: string;
  readonly name: string;
  /** The character's portrait. */
  readonly img?: string;
  readonly orders: readonly OrderRow[];
  readonly cards: readonly CardRow[];
  readonly staff: readonly StaffRowView[];
  readonly gardens: readonly GardenRow[];
}

export interface ScanDeps {
  readonly port: FoundryPort;
  readonly messages: () => readonly ChatMessageDocument[];
  /** Whether a user owns the character; cards count only from them or GMs. */
  readonly canUserManage: OwnsCharacter;
}

const roomsOf = (character: ActorDocument): readonly FacilityItem[] =>
  character.items.filter(isFacility) as FacilityItem[];

/** A Garden with no type yet; its list in the wizard sets one. */
const untypedGarden = (facility: FacilityItem): boolean =>
  roomKind(facility) === GARDEN &&
  readGardenTypes(flag(facility, FLAG.gardenTypes), facility.system.size ?? "")
    .length === 0;

const nameOf = (doc: unknown): string => {
  const name = (doc as { name?: unknown } | null | undefined)?.name;
  return typeof name === "string" ? name : "";
};

function orderRows(
  character: ActorDocument,
  bastion: ActorDocument,
  cards: readonly OrderCard[],
  port: FoundryPort,
): readonly OrderRow[] {
  return roomsOf(character).flatMap((facility) => {
    const hold = holdOf(bastion, facility.id);
    if (!hold) return [];
    const { progress, craft } = facility.system;
    const card = runningCard(cards, facility.id, progress.order);
    return [
      {
        facilityId: facility.id,
        room: facility.name,
        order: progress.order,
        item: craft.item ? nameOf(port.fromUuidSync(craft.item)) : "",
        daysLeft: Math.max(0, (progress.max ?? 0) - progress.value),
        rulesGp: hold.costGp,
        reason: hold.reason,
        card: card ? { gold: card.gold, paid: card.paid } : null,
        // Its type, once set, records the harvest: nothing else to decide.
        choice:
          progress.order === "harvest" && untypedGarden(facility)
            ? "later"
            : orderDefault(progress.paid, card),
      },
    ];
  });
}

/** The ids of the running orders' cards, which their rooms decide. */
function runningIds(
  character: ActorDocument,
  cards: readonly OrderCard[],
): ReadonlySet<string> {
  return new Set(
    roomsOf(character).flatMap((facility) => {
      const card = runningCard(
        cards,
        facility.id,
        facility.system.progress.order,
      );
      return card && facility.system.progress.order ? [card.id] : [];
    }),
  );
}

function cardRows(
  character: ActorDocument,
  cards: readonly OrderCard[],
): readonly CardRow[] {
  return oldUnpaidCards(cards, runningIds(character, cards)).map((card) => ({
    messageId: card.id,
    room: character.items.get(card.facilityId)?.name ?? "",
    order: card.order,
    gold: card.gold,
  }));
}

function staffView(
  character: ActorDocument,
  bastion: ActorDocument,
  port: FoundryPort,
): readonly StaffRowView[] {
  const met = readMetStaff(flag(bastion, FLAG.metStaff));
  const slots = placedSlots(character);
  return staffRows(slots, placedActors(character, slots, port))
    .filter((row) => row.canLink)
    .map((row) => ({
      uuid: row.uuid,
      role: row.role,
      name: nameOf(port.fromUuidSync(row.uuid)),
      rooms: row.rooms.map((id) => character.items.get(id)?.name ?? ""),
      suggested: met.has(row.uuid),
    }));
}

function gardenRows(
  character: ActorDocument,
  port: FoundryPort,
): readonly GardenRow[] {
  return roomsOf(character)
    .filter(untypedGarden)
    .map((facility) => {
      const { progress, craft } = facility.system;
      const item =
        progress.order === "harvest" && craft.item
          ? (port.fromUuidSync(craft.item) as
              { system?: { identifier?: unknown } } | undefined)
          : undefined;
      const identifier = item?.system?.identifier;
      return {
        facilityId: facility.id,
        room: facility.name,
        slots: gardenSlots(facility.system.size ?? ""),
        guess:
          guessGardenType(
            typeof identifier === "string" ? identifier : undefined,
          ) ?? null,
      };
    });
}

const hasRows = (c: CharacterRows): boolean =>
  c.orders.length + c.cards.length + c.staff.length + c.gardens.length > 0;

/** Every character with a bastion and something to decide. */
export function scanAdoption(deps: ScanDeps): readonly CharacterRows[] {
  const messages = deps.messages();
  return deps.port.characters().flatMap((character) => {
    const bastion = findBastionActor(character, deps.port);
    if (!bastion) return [];
    const cards = orderCardsOf(character, messages, deps.canUserManage);
    const rows: CharacterRows = {
      uuid: character.uuid,
      name: character.name,
      ...(character.img ? { img: character.img } : {}),
      orders: orderRows(character, bastion, cards, deps.port),
      cards: cardRows(character, cards),
      staff: staffView(character, bastion, deps.port),
      gardens: gardenRows(character, deps.port),
    };
    return hasRows(rows) ? [rows] : [];
  });
}
