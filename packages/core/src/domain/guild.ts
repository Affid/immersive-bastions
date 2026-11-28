/**
 * The Guildhall's guild and its assignments (docs/PLAN.md, 8.6). The
 * guild lives in a facility flag owners can write, so it is checked on
 * every read.
 */

export const GUILDHALL = "guildhall";
export const GUILDS = [
  "adventurers",
  "bakers",
  "brewers",
  "masons",
  "shipbuilders",
  "thieves",
] as const;
export type Guild = (typeof GUILDS)[number];

/** Days of the assignments that roll them; the others take the order's. */
export const GUILD_DAYS_FORMULA = "1d6 + 1";
const ROLLS_DAYS: readonly Guild[] = ["adventurers", "thieves"];

const BAKERS_GP = 500;
const BREWERS_BARRELS = 50;
const BARREL_GP = 10;

export type GuildResult =
  | { readonly kind: "gold"; readonly gp: number }
  | {
      readonly kind: "goods";
      readonly quantity: number;
      readonly priceGp: number;
    }
  /** The GM decides what the assignment brings. */
  | { readonly kind: "gm" };

export function readGuild(raw: unknown): Guild | undefined {
  return GUILDS.find((guild) => guild === raw);
}

export function guildRollsDays(guild: Guild): boolean {
  return ROLLS_DAYS.includes(guild);
}

/** What a finished assignment brings that the module can deliver. */
export function guildResult(guild: Guild): GuildResult {
  if (guild === "bakers") return { kind: "gold", gp: BAKERS_GP };
  if (guild === "brewers")
    return { kind: "goods", quantity: BREWERS_BARRELS, priceGp: BARREL_GP };
  return { kind: "gm" };
}
