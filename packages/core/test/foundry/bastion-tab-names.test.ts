import { describe, expect, it } from "vitest";
import {
  BASTION_TABS,
  isBastionTab,
  tabNamed,
} from "../../src/foundry/bastion-tab-names.ts";

describe("isBastionTab", () => {
  it("knows the window's tabs and nothing else", () => {
    expect(BASTION_TABS).toEqual([
      "overview",
      "facilities",
      "plan",
      "staff",
      "ledger",
      "guide",
    ]);
    for (const tab of BASTION_TABS) expect(isBastionTab(tab)).toBe(true);
    expect(isBastionTab("history")).toBe(false);
  });
});

describe("tabNamed", () => {
  it("reads a tab's name, and the Rooms tab's old name as Facilities", () => {
    expect(tabNamed("plan")).toBe("plan");
    expect(tabNamed("guide")).toBe("guide");
    expect(tabNamed("rooms")).toBe("facilities");
    expect(tabNamed("history")).toBeUndefined();
    expect(tabNamed(undefined)).toBeUndefined();
  });
});
