import { describe, expect, it } from "vitest";
import {
  GUILD_DAYS_FORMULA,
  GUILDHALL,
  GUILDS,
  guildRollsDays,
  readGuild,
  type Guild,
} from "../../src/domain/guild.ts";
import { guildResult } from "../../src/domain/guild-result.ts";

describe("the guilds", () => {
  it("names the facility, the six guilds and the days' roll", () => {
    expect(GUILDHALL).toBe("guildhall");
    expect(GUILDS).toEqual([
      "adventurers",
      "bakers",
      "brewers",
      "masons",
      "shipbuilders",
      "thieves",
    ]);
    expect(GUILD_DAYS_FORMULA).toBe("1d6 + 1");
  });
});

describe("readGuild", () => {
  it("reads each of the six", () => {
    for (const guild of GUILDS) expect(readGuild(guild)).toBe(guild);
  });

  it("reads anything else as no guild", () => {
    for (const raw of [
      "pirates",
      "Bakers",
      "",
      "constructor",
      undefined,
      null,
      3,
      ["bakers"],
    ])
      expect(readGuild(raw)).toBeUndefined();
  });
});

describe("guildRollsDays", () => {
  it("rolls the days for the Adventurers' and Thieves' assignments", () => {
    expect(GUILDS.filter(guildRollsDays)).toEqual(["adventurers", "thieves"]);
  });
});

describe("guildResult", () => {
  it("brings the Bakers' gold and the Brewers' barrels", () => {
    expect(guildResult("bakers")).toEqual({ kind: "gold", gp: 500 });
    expect(guildResult("brewers")).toEqual({
      kind: "goods",
      quantity: 50,
      priceGp: 10,
    });
  });

  it("leaves the other four to the GM", () => {
    const others: readonly Guild[] = [
      "adventurers",
      "masons",
      "shipbuilders",
      "thieves",
    ];
    for (const guild of others)
      expect(guildResult(guild)).toEqual({ kind: "gm" });
  });
});
