/**
 * What a Menagerie, War Room or Guildhall recruit order brings in, chosen
 * when the order is issued. It lives in a flag owners can write, so it is
 * checked on every read.
 */
import { constructOf } from "./constructs.ts";
import { readGuild, type Guild } from "./guild.ts";
import { creatureCost, creatureRoom } from "./menagerie.ts";
import { MAX_SOLDIERS, WAR_ROOM } from "./war-room.ts";

export type RecruitChoice =
  | {
      readonly kind: "creature";
      readonly sourceUuid: string;
      readonly name: string;
      readonly size: string;
      readonly cr: number;
    }
  | { readonly kind: "lieutenant" }
  | {
      readonly kind: "soldiers";
      readonly count: number;
      readonly mounted: boolean;
    }
  | { readonly kind: "guild"; readonly guild: Guild };

/** A creature room's and War Room's recruits are chosen before they're issued. */
export function choosesRecruit(subtype: string, order: string): boolean {
  return (
    order === "recruit" &&
    (creatureRoom(subtype) !== undefined || subtype === WAR_ROOM)
  );
}

/**
 * The days and gold a recruit is issued or queued with, by its room's
 * rule: a construct's own, a creature's by challenge rating (none at the
 * Grove), troops for nothing; the GM's client prices it again.
 */
export function recruitCosts(
  kind: string,
  recruit: RecruitChoice,
  turnDays: number,
): { readonly days: number; readonly gold: number } {
  if (recruit.kind !== "creature") return { days: turnDays, gold: 0 };
  const room = creatureRoom(kind);
  if (!room?.listed)
    return { days: turnDays, gold: creatureCost(recruit.cr, room) ?? 0 };
  const construct = constructOf(recruit.sourceUuid);
  return construct
    ? { days: construct.days, gold: construct.gold }
    : { days: turnDays, gold: 0 };
}

/** Creatures come from a compendium, picked in dnd5e's browser. */
const SOURCE =
  /^Compendium\.[A-Za-z0-9_-]{1,64}\.[A-Za-z0-9_-]{1,64}\.Actor\.[A-Za-z0-9]{1,64}$/;
const MAX_NAME = 200;
/** dnd5e's actor sizes and its highest challenge rating. */
const ACTOR_SIZES: readonly string[] = [
  "tiny",
  "sm",
  "med",
  "lg",
  "huge",
  "grg",
];
const MAX_CR = 30;

type Raw = Readonly<Record<string, unknown>>;

function readCreature(raw: Raw): RecruitChoice | undefined {
  const { sourceUuid, name, size, cr } = raw;
  if (typeof sourceUuid !== "string" || !SOURCE.test(sourceUuid))
    return undefined;
  if (typeof name !== "string" || name.length === 0 || name.length > MAX_NAME)
    return undefined;
  // Any creature; each room's own limits are checked against its source.
  if (typeof size !== "string" || !ACTOR_SIZES.includes(size)) return undefined;
  if (typeof cr !== "number" || !(cr >= 0 && cr <= MAX_CR)) return undefined;
  return { kind: "creature", sourceUuid, name, size, cr };
}

function readSoldiers(raw: Raw): RecruitChoice | undefined {
  const { count, mounted } = raw;
  if (typeof mounted !== "boolean") return undefined;
  if (typeof count !== "number" || !Number.isInteger(count)) return undefined;
  if (count < 1 || count > MAX_SOLDIERS) return undefined;
  return { kind: "soldiers", count, mounted };
}

function readGuildChoice(raw: Raw): RecruitChoice | undefined {
  const guild = readGuild(raw.guild);
  return guild ? { kind: "guild", guild } : undefined;
}

export function readRecruitChoice(raw: unknown): RecruitChoice | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return undefined;
  const record = raw as Raw;
  switch (record.kind) {
    case "creature":
      return readCreature(record);
    case "lieutenant":
      return { kind: "lieutenant" };
    case "soldiers":
      return readSoldiers(record);
    case "guild":
      return readGuildChoice(record);
    default:
      return undefined;
  }
}
