/**
 * What a Guildhall's finished assignment brings (docs/PLAN.md, 8.6). Only
 * the GM's chunk needs it, so it stays out of `guild.ts`, which the entry
 * loads.
 */
import type { Guild } from "./guild.ts";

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

/** What a finished assignment brings that the module can deliver. */
export function guildResult(guild: Guild): GuildResult {
  if (guild === "bakers") return { kind: "gold", gp: BAKERS_GP };
  if (guild === "brewers")
    return { kind: "goods", quantity: BREWERS_BARRELS, priceGp: BARREL_GP };
  return { kind: "gm" };
}
