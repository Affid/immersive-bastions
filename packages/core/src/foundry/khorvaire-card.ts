import { MODULE_ID } from "../constants.ts";
import { constructOf } from "../domain/constructs.ts";
import {
  favorRefused,
  houseFaction,
  readFavorAt,
  readHouse,
  renownWith,
} from "../domain/dragonmark.ts";
import { manifestCharm, readPlane } from "../domain/khorvaire-charms.ts";
import {
  CONSTRUCT_FORGE,
  DRAGONMARK_OUTPOST,
  INQUISITIVE_AGENCY,
  KUNDARAK_VAULT,
  MANIFEST_ZONE,
  isTravel,
  settlingOrder,
} from "../domain/khorvaire-rooms.ts";
import { creatureRoom, defendsInAttack } from "../domain/menagerie.ts";
import type { ResearchNote } from "../domain/research.ts";
import { isExpired, readRestItemFlag } from "../domain/rest-item-flag.ts";
import { roomKind } from "../domain/room-kind.ts";
import { flag, FLAG } from "./flags.ts";
import { goldText } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import { liveRenownOn } from "./renown.ts";
import { researchNoteOf } from "./research-note.ts";
import { orderRecordOf } from "./room-store.ts";
import { goodsLine, tradeLines } from "./trade-text.ts";
import {
  isFacility,
  itemsOf,
  loadedActor,
  type ActorDocument,
  type FacilityItem,
} from "./types.ts";

/**
 * The Forge of the Artificer rooms' state lines on their cards
 * (docs/PLAN.md 13, item 349), in the Bastion window's chunk:
 * the Agency and the Zone waiting while the bastion travels and settling
 * after a move, the construct being built, the Zone's held charm, a used
 * House Favor, the Vault's limits at the owner's level; and creatures
 * kept off defence, for every creature room.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

/** A line on a card; boxed (`.ib-note`) when it says why something waits. */
export interface CardLine {
  readonly text: string;
  readonly box?: true;
}

const S = `${MODULE_ID}.bastion.rooms.state`;

const boxed = (text: string): CardLine => ({ text, box: true });

/** Whether the room runs an order of this kind. */
const runs = (facility: FacilityItem, order: string): boolean =>
  facility.system.progress.order === order &&
  (facility.system.progress.max ?? 0) > 0;

/**
 * The note of the room's running order (research, a noble's Recruit, a
 * helm's Travel): as the GM's client recorded it, else the room's own.
 */
export function runningNote(
  facility: FacilityItem,
  bastion: ActorDocument | undefined,
): ResearchNote | null {
  const { order } = facility.system.progress;
  if (!["research", "recruit", "empower"].includes(order)) return null;
  const record = bastion ? orderRecordOf(bastion, facility.id) : undefined;
  return (
    (record?.order === order ? record.note : null) ??
    researchNoteOf(facility, order)
  );
}

/** The character's helm whose Travel runs, if any. */
function travellingHelm(character: ActorDocument): FacilityItem | undefined {
  return character.items.find(
    (item) =>
      isFacility(item) &&
      isTravel(roomKind(item), item.system.progress.order) &&
      runs(item, "empower"),
  ) as FacilityItem | undefined;
}

/**
 * Where the bastion travels, for the Overview: the running Travel's
 * destination, empty when not known; undefined while no helm travels.
 */
export function travelDestination(
  character: ActorDocument,
  bastion: ActorDocument | undefined,
): string | undefined {
  const helm = travellingHelm(character);
  if (!helm) return undefined;
  const note = runningNote(helm, bastion);
  return note?.kind === "travel" ? note.destination : "";
}

/** The GM's client marked the room's running order as its settling one. */
function settlingRecorded(
  facility: FacilityItem,
  bastion: ActorDocument | undefined,
): boolean {
  const records = bastion ? flag(bastion, FLAG.orderRecords) : undefined;
  const raw =
    typeof records === "object" && records !== null
      ? (records as Readonly<Record<string, unknown>>)[facility.id]
      : undefined;
  return (raw as { settling?: unknown } | undefined)?.settling === true;
}

/**
 * The Agency and the Zone (docs/PLAN.md 13, item 347): waiting while the bastion travels; after
 * a move, what their next order does, or what the settling one does.
 */
function settleLines(
  facility: FacilityItem,
  character: ActorDocument,
  bastion: ActorDocument | undefined,
  l: Localize,
): readonly CardLine[] {
  const kind = roomKind(facility);
  const order = settlingOrder(kind);
  if (!order) return [];
  const agency = kind === INQUISITIVE_AGENCY;
  const running = runs(facility, order);
  if (travellingHelm(character) && !running) {
    const name = l(`DND5E.FACILITY.Orders.${order}.inf`);
    return [boxed(l(`${S}.travelling`, { order: name }))];
  }
  if (flag(facility, FLAG.unsettled) !== true) return [];
  if (!running) return [boxed(l(`${S}.${agency ? "network" : "relink"}`))];
  if (!settlingRecorded(facility, bastion)) return [];
  return [boxed(l(`${S}.${agency ? "networkBuilding" : "relinking"}`))];
}

/** The construct a Construct Forge builds, and its days so far. */
function buildingLines(
  facility: FacilityItem,
  bastion: ActorDocument | undefined,
  l: Localize,
): readonly CardLine[] {
  if (roomKind(facility) !== CONSTRUCT_FORGE || !runs(facility, "recruit"))
    return [];
  const recruit = orderRecordOf(bastion, facility.id)?.recruit;
  if (recruit?.kind !== "creature") return [];
  const construct = constructOf(recruit.sourceUuid);
  const name = construct
    ? l(`${MODULE_ID}.constructs.name.${construct.key}`)
    : recruit.name;
  const { value, max } = facility.system.progress;
  const data = { construct: name, done: String(value), max: String(max) };
  return [{ text: l(`${S}.building`, data) }];
}

/** Under the running order: travel and settling, the construct built. */
export function stateLines(
  facility: FacilityItem,
  character: ActorDocument,
  bastion: ActorDocument | undefined,
  l: Localize,
): readonly CardLine[] {
  return [
    ...settleLines(facility, character, bastion, l),
    ...buildingLines(facility, bastion, l),
  ];
}

export interface ModeLineDeps {
  readonly port: Pick<FoundryPort, "worldTime">;
  /** dnd5e's Renown setting; read live when absent. */
  readonly renownOn?: () => boolean;
}

/** The owner's charm of the Zone's plane, while held. */
function heldLines(
  facility: FacilityItem,
  character: ActorDocument,
  now: number,
  l: Localize,
): readonly CardLine[] {
  const plane = readPlane(flag(facility, FLAG.plane));
  if (!plane) return [];
  const key = manifestCharm(plane);
  const held = itemsOf(character).find((item) => {
    const charm = readRestItemFlag(item.getFlag(MODULE_ID, FLAG.restItem));
    return (
      charm?.kind === "charm" && charm.key === key && !isExpired(charm, now)
    );
  });
  return held ? [boxed(l(`${S}.held`, { charm: held.name }))] : [];
}

/** House Favor used at the owner's renown, while it can't be asked again. */
function favorLines(
  facility: FacilityItem,
  character: ActorDocument,
  renownOn: () => boolean,
  l: Localize,
): readonly CardLine[] {
  const house = readHouse(flag(facility, FLAG.house));
  const at = readFavorAt(flag(facility, FLAG.favorAt));
  if (!house || at === undefined || !renownOn()) return [];
  const renown = renownWith(itemsOf(character), houseFaction(house));
  if (!favorRefused(at, renown)) return [];
  const data = {
    renown: String(at),
    house: l(`${MODULE_ID}.dragonmark.house.${house}`),
  };
  return [boxed(l(`${MODULE_ID}.dragonmark.favorUsed`, data))];
}

/** Under the room's mode: the Zone's held charm, a used House Favor. */
export function modeLines(
  facility: FacilityItem,
  character: ActorDocument,
  deps: ModeLineDeps,
  l: Localize,
): readonly CardLine[] {
  const kind = roomKind(facility);
  if (kind === MANIFEST_ZONE)
    return heldLines(facility, character, deps.port.worldTime(), l);
  if (kind === DRAGONMARK_OUTPOST)
    return favorLines(facility, character, deps.renownOn ?? liveRenownOn, l);
  return [];
}

const amount = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;

/**
 * A Kundarak Vault's trade (docs/PLAN.md 13, item 344): what it holds and its limits at the
 * owner's level, in place of the goods line; undefined for other rooms.
 */
export function vaultTrade(
  facility: FacilityItem,
  l: Localize,
): readonly string[] | undefined {
  const { trade } = facility.system;
  if (roomKind(facility) !== KUNDARAK_VAULT || !trade) return undefined;
  const goods = goodsLine(trade, l);
  const rest = tradeLines(facility.system, l).filter((line) => line !== goods);
  const max = amount(trade.stock?.max);
  if (max <= 0) return rest;
  const held = amount(trade.stock?.value);
  const level = facility.parent?.system.details?.level ?? 1;
  const limits = l(`${S}.vaultLimits`, {
    max: goldText(max),
    profit: String(amount(trade.profit)),
    level: String(level),
  });
  return [
    ...(held > 0 ? [l(`${S}.vaultHolds`, { value: goldText(held) })] : []),
    limits,
    ...rest,
  ];
}

/** The owner's creatures a creature room keeps off defence. */
export function offDefence(
  facility: FacilityItem,
  port: Pick<FoundryPort, "fromUuidSync">,
): number {
  const kind = roomKind(facility);
  const character = facility.parent?.uuid;
  if (!creatureRoom(kind) || !character) return 0;
  return (facility.system.defenders?.value ?? []).filter((uuid) => {
    const actor = loadedActor(port.fromUuidSync(uuid));
    if (!actor) return false;
    const traits = {
      role: flag(actor, FLAG.role),
      ownerUuid: flag(actor, FLAG.owner),
      defends: flag(actor, FLAG.defends),
    };
    return !defendsInAttack(traits, character, kind);
  }).length;
}
