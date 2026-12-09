import { checkCraftCaps, refuses, type MagicCategory } from "../domain/caps.ts";
import {
  GUILD_DAYS_FORMULA,
  GUILDHALL,
  guildRollsDays,
  readGuild,
} from "../domain/guild.ts";
import { constructOf } from "../domain/constructs.ts";
import {
  checkCreature,
  creatureCost,
  creatureRoom,
  type CreatureRoom,
} from "../domain/menagerie.ts";
import {
  correctionsFor,
  daysAfter,
  ruleCost,
  type Corrections,
} from "../domain/order-cost.ts";
import { readRecruitChoice, type RecruitChoice } from "../domain/recruit.ts";
import {
  MAKES_ITEMS,
  type RoomOrder,
  type TradeState,
} from "../domain/room-order.ts";
import { WAR_ROOM } from "../domain/war-room.ts";
import { candidateFrom } from "./candidate.ts";
import type { CategoryItem } from "./categories.ts";
import { creatureTraits } from "./creatures.ts";
import { flag, FLAG } from "./flags.ts";
import {
  gatherFacts,
  type CostLookups,
  type PriceChoices,
} from "./order-facts.ts";
import type { FoundryPort } from "./port.ts";
import {
  roomVerdict,
  runningVerdict,
  type RoomVerdict,
} from "./room-craft-check.ts";
import type { ModuleSettings } from "./settings.ts";
import type { ChatMessageDocument, FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * The GM's side of an order's price: the crafting limits checked again,
 * a recruit's creature read from its source, and the rules' gold and
 * days. Nothing here trusts an amount the asking client sent.
 */

export interface PriceDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  readonly lookups: CostLookups;
  readonly categoryOf: (item: CategoryItem) => MagicCategory | undefined;
}

function magicRefuses(
  facility: FacilityItem,
  doc: unknown,
  deps: PriceDeps,
): boolean {
  const candidate = candidateFrom(doc, deps.categoryOf);
  if (!candidate) return true;
  const findings = checkCraftCaps(candidate, {
    facility: roomKind(facility),
    ownerLevel: facility.parent?.system.details?.level ?? 0,
  });
  return refuses(findings);
}

/**
 * Loads the room's craft or harvest item, so the checks below, which read
 * it synchronously, see the whole item. Until something loads it, a
 * compendium item reads as a bare index entry with no system data (at
 * the GM's login, docs/PLAN.md 8.2), which the limits refuse. A failed
 * load is left to those checks, which then fail closed as before.
 */
export async function loadCraftItem(
  room: RoomOrder,
  port: FoundryPort,
): Promise<void> {
  if (!room.craftItem) return;
  try {
    await port.fromUuid(room.craftItem);
  } catch {
    // Unreadable: the synchronous checks refuse it.
  }
}

/**
 * Whether the crafting limits refuse the room's craft or harvest (fail
 * closed): the magic item rules, then the room's own lists (M6 part 4).
 */
export function capsRefuse(
  facility: FacilityItem,
  room: RoomOrder,
  deps: PriceDeps,
): boolean {
  if (!MAKES_ITEMS.has(room.order) || !room.craftItem) return false;
  const settings = deps.settings();
  if (!settings.enforceCaps) return false;
  const doc = deps.port.fromUuidSync(room.craftItem);
  if (room.order === "craft" && magicRefuses(facility, doc, deps)) return true;
  return roomVerdict(facility, room.order, doc, settings).kind === "refused";
}

/** The room's verdict on what it runs, for the unlisted hold and pricing. */
export function craftRules(
  facility: FacilityItem,
  room: RoomOrder,
  deps: PriceDeps,
): RoomVerdict {
  return runningVerdict(facility, room, deps.settings(), deps.port);
}

export interface RecruitPrice {
  readonly choice: RecruitChoice | null;
  readonly gp?: number;
  /** Its own days, set exactly: a Construct Forge's construct. */
  readonly days?: number;
}

/** What the recruit adds to an order's price: its gold and its own days. */
export function recruitChoices(
  recruit: RecruitPrice,
): Pick<PriceChoices, "recruitGp" | "recruitDays"> {
  return {
    ...(recruit.gp === undefined ? {} : { recruitGp: recruit.gp }),
    ...(recruit.days === undefined ? {} : { recruitDays: recruit.days }),
  };
}

interface SourceActor {
  readonly type?: unknown;
  readonly name?: unknown;
}

/**
 * A creature room's creature as its source says, priced by the room: a
 * construct at its list's gold and days.
 */
async function creatureFrom(
  choice: Extract<RecruitChoice, { kind: "creature" }>,
  port: FoundryPort,
  room: CreatureRoom,
): Promise<RecruitPrice | undefined> {
  const source = (await port.fromUuid(choice.sourceUuid)) as
    (SourceActor & Parameters<typeof creatureTraits>[0]) | null;
  const traits = { ...creatureTraits(source), source: choice.sourceUuid };
  const refusal = checkCreature(traits, [], room);
  const construct = room.listed ? constructOf(choice.sourceUuid) : undefined;
  const gp = construct ? construct.gold : creatureCost(traits.cr, room);
  if (source?.type !== "npc" || (refusal && refusal !== "space"))
    return undefined;
  if (gp === undefined) return undefined;
  const name = typeof source.name === "string" ? source.name : choice.name;
  return {
    choice: {
      ...choice,
      name,
      cr: traits.cr as number,
      size: traits.size as string,
    },
    gp,
    ...(construct ? { days: construct.days } : {}),
  };
}

/**
 * What a recruit order brings in and costs, from the choice the owner
 * left on the facility, checked here; undefined when it doesn't hold.
 */
export async function recruitPrice(
  facility: FacilityItem,
  room: RoomOrder,
  port: FoundryPort,
): Promise<RecruitPrice | undefined> {
  if (room.order !== "recruit") return { choice: null };
  const subtype = roomKind(facility);
  const choice = readRecruitChoice(flag(facility, FLAG.recruit));
  const creatures = creatureRoom(subtype);
  if (creatures)
    return choice?.kind === "creature"
      ? creatureFrom(choice, port, creatures)
      : undefined;
  if (subtype === WAR_ROOM)
    return choice?.kind === "lieutenant" || choice?.kind === "soldiers"
      ? { choice }
      : undefined;
  if (subtype === GUILDHALL) {
    const guild = readGuild(flag(facility, FLAG.guild));
    return guild ? { choice: { kind: "guild", guild } } : undefined;
  }
  return { choice: null };
}

export interface Priced {
  readonly costGp: number;
  /** The room's days once the rules apply. */
  readonly days: number;
  readonly corrections: Corrections;
  /** No rule (Fully Stock): the GM decides. */
  readonly unpriced: boolean;
}

/** The gold and days the card says; a GM's own numbers stand. */
export function typedCosts(message: ChatMessageDocument): {
  readonly gold: number;
  readonly days: number;
} {
  const costs = (
    message.system as { costs?: { gold?: unknown; days?: unknown } }
  ).costs;
  const whole = (v: unknown): number =>
    Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : 0;
  return { gold: whole(costs?.gold), days: whole(costs?.days) };
}

/** The rules' gold and days for the room, and what the room needs fixed. */
export async function priceByRules(
  room: RoomOrder,
  choices: PriceChoices,
  typedGold: number,
  deps: PriceDeps,
): Promise<Priced> {
  const facts = await gatherFacts(
    room,
    choices,
    deps.lookups,
    deps.port.turnDays(),
  );
  const rule = ruleCost(room, facts);
  const corrections = correctionsFor(room, rule, facts);
  const days = daysAfter(room, rule);
  return rule.kind === "priced"
    ? { costGp: rule.gold, days, corrections, unpriced: false }
    : { costGp: typedGold, days, corrections, unpriced: true };
}

/**
 * A guild assignment whose days are rolled (Adventurers', Thieves'):
 * rolled once, only when the GM's client records the order, and set
 * exactly, even below the order's own days.
 */
export async function rolledDays(
  choice: RecruitChoice | null,
  priced: Priced,
  port: FoundryPort,
): Promise<Priced> {
  if (choice?.kind !== "guild" || !guildRollsDays(choice.guild)) return priced;
  const { total } = await port.roll(GUILD_DAYS_FORMULA);
  if (!Number.isSafeInteger(total) || total < 1) return priced;
  return {
    ...priced,
    days: total,
    corrections: { ...priced.corrections, days: total },
  };
}

/** A trade with no deal, as dnd5e leaves a room that buys and sells nothing. */
const NO_DEAL: TradeState = Object.freeze({
  operation: null,
  value: null,
  creatures: Object.freeze([]),
  stocked: false,
});

const NO_DEAL_UPDATE = Object.freeze({
  "system.trade.pending.operation": null,
  "system.trade.pending.stocked": false,
  "system.trade.pending.value": null,
  "system.trade.pending.creatures": [],
});

/**
 * Sets the rules' days, lowers a too-dear livestock sale, clears a deal a
 * free trade can't have and sets a harvest's number, as the rules say;
 * the room as corrected.
 */
export async function correctRoom(
  facility: FacilityItem,
  room: RoomOrder,
  corrections: Corrections,
): Promise<RoomOrder> {
  const { days, salePrice, clearTrade, quantity } = corrections;
  const update = {
    ...(days === undefined ? {} : { "system.progress.max": days }),
    ...(quantity === undefined ? {} : { "system.craft.quantity": quantity }),
    ...(salePrice === undefined
      ? {}
      : { "system.trade.pending.value": salePrice }),
    ...(clearTrade ? NO_DEAL_UPDATE : {}),
  };
  if (Object.keys(update).length > 0) await facility.update(update);
  return {
    ...room,
    days: days ?? room.days,
    quantity: quantity ?? room.quantity,
    trade: clearTrade ? NO_DEAL : tradeAfter(room.trade, salePrice),
  };
}

function tradeAfter(
  trade: TradeState | null,
  salePrice: number | undefined,
): TradeState | null {
  return trade && salePrice !== undefined
    ? { ...trade, value: salePrice }
    : trade;
}
