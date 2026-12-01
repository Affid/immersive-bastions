import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BASTION_TABS } from "../../packages/core/src/foundry/bastion-tab-names.ts";

/**
 * The Bastion window's tab labels are keys built in code
 * (`bastion.tabs.${tab}`), which `keys.test.ts` can't see.
 */
const file = join(
  import.meta.dirname,
  "..",
  "..",
  "packages",
  "core",
  "lang",
  "en.json",
);
const lang = JSON.parse(readFileSync(file, "utf8")) as {
  "immersive-bastions": { bastion: { tabs: Record<string, unknown> } };
};

describe("the Bastion window's tab labels", () => {
  it("has an English label for every tab", () => {
    const labels = lang["immersive-bastions"].bastion.tabs;

    for (const tab of BASTION_TABS) expect(typeof labels[tab]).toBe("string");
  });
});
