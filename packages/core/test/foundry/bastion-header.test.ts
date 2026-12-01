import { describe, expect, it } from "vitest";
import type { BastionSummary } from "../../src/domain/next-steps.ts";
import { headerHtml } from "../../src/foundry/bastion-header.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}(${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")})`
    : key;

const summary = (over: Partial<BastionSummary> = {}): BastionSummary => ({
  facilities: [],
  steps: [],
  counts: {
    working: 1,
    idle: 0,
    awaiting: 1,
    locked: 1,
    disabled: 0,
    unbuilt: 0,
  },
  mode: "orders",
  choices: 0,
  turn: 3,
  purse: { pp: 0, gp: 140, ep: 0, sp: 0, cp: 0 },
  ...over,
});

describe("headerHtml", () => {
  it("shows the portrait, the bastion's name, the turn, what waits and the purse", () => {
    // Act
    const html = headerHtml(
      { name: "Seren", img: "seren.webp", bastionName: "Seren's Keep" },
      summary(),
      l,
    );

    // Assert
    expect(html).toContain('<img class="ib-avatar" src="seren.webp" alt="">');
    expect(html).toContain("Seren&#39;s Keep");
    expect(html).toContain(
      "immersive-bastions.sheet.turn(turn=3,mode=immersive-bastions.panel.mode.orders)",
    );
    expect(html).toContain("immersive-bastions.bastion.waiting(count=2)");
    expect(html).toContain("140 immersive-bastions.coins.gp");
  });

  it("names the bastion after the character when dnd5e's name is empty, and waits on nothing", () => {
    const html = headerHtml(
      { name: "Seren <b>", img: null, bastionName: "" },
      summary({ counts: { ...summary().counts, awaiting: 0, locked: 0 } }),
      l,
    );

    expect(html).toContain(
      "immersive-bastions.bastion.actorName(name=Seren &lt;b&gt;)",
    );
    expect(html).not.toContain("ib-avatar");
    expect(html).not.toContain("bastion.waiting");
  });

  it("leaves the turn and purse out while the bastion isn't set up", () => {
    const html = headerHtml(
      { name: "Seren", img: null, bastionName: "Keep" },
      undefined,
      l,
    );

    expect(html).toContain("Keep");
    expect(html).not.toContain("sheet.turn");
    expect(html).not.toContain("ib-purse");
  });
});
