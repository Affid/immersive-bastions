/**
 * The Guildhall's guild and its assignments' days (docs/PLAN.md, 8.6).
 * The guild lives in a facility flag owners can write, so it is checked
 * on every read. What an assignment brings is in `guild-result.ts`.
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

export function readGuild(raw: unknown): Guild | undefined {
  return GUILDS.find((guild) => guild === raw);
}

export function guildRollsDays(guild: Guild): boolean {
  return ROLLS_DAYS.includes(guild);
}
