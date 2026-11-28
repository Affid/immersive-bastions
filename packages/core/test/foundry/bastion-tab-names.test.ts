import { describe, expect, it } from "vitest";
import {
  BASTION_TABS,
  isBastionTab,
} from "../../src/foundry/bastion-tab-names.ts";

describe("isBastionTab", () => {
  it("knows the four tabs and nothing else", () => {
    for (const tab of BASTION_TABS) expect(isBastionTab(tab)).toBe(true);
    expect(isBastionTab("history")).toBe(false);
  });
});
