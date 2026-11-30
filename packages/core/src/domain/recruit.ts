/**
 * What a Menagerie, War Room or Guildhall recruit order brings in, chosen
 * when the order is issued. It lives in a flag owners can write, so it is
 * checked on every read.
 */
import { readGuild, type Guild } from "./guild.ts";
import { CREATURE_SIZES, MAX_CREATURE_CR, MENAGERIE } from "./menagerie.ts";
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

/** A Menagerie's and War Room's recruits are chosen before they're issued. */
export function choosesRecruit(subtype: string, order: string): boolean {
  return order === "recruit" && (subtype === MENAGERIE || subtype === WAR_ROOM);
}

/** Creatures come from a compendium, picked in dnd5e's browser. */
const SOURCE =
  /^Compendium\.[A-Za-z0-9_-]{1,64}\.[A-Za-z0-9_-]{1,64}\.Actor\.[A-Za-z0-9]{1,64}$/;
const MAX_NAME = 200;

type Raw = Readonly<Record<string, unknown>>;

function readCreature(raw: Raw): RecruitChoice | undefined {
  const { sourceUuid, name, size, cr } = raw;
  if (typeof sourceUuid !== "string" || !SOURCE.test(sourceUuid))
    return undefined;
  if (typeof name !== "string" || name.length === 0 || name.length > MAX_NAME)
    return undefined;
  if (typeof size !== "string" || !CREATURE_SIZES.includes(size))
    return undefined;
  if (typeof cr !== "number" || !(cr >= 0 && cr <= MAX_CREATURE_CR))
    return undefined;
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
