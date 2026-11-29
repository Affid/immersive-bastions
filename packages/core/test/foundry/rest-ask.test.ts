import { describe, expect, it, vi } from "vitest";
import { askGift, askTheater } from "../../src/foundry/rest-ask.ts";
import { fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const candidates = [
  { uuid: "Actor.a1", name: "Ann <b>" },
  { uuid: "Actor.b1", name: "Bo" },
];

describe("askGift", () => {
  it("offers the three charms and the characters, the owner chosen", async () => {
    // Arrange
    const world = fakeWorld();
    const form = vi.fn(() =>
      Promise.resolve({ charm: "heroism", target: "Actor.b1" }),
    );

    // Act
    const picked = await askGift(
      { room: "Observatory", candidates, ticked: "Actor.b1" },
      world.port,
      form,
    );

    // Assert
    expect(picked).toEqual({ charm: "heroism", targetUuid: "Actor.b1" });
    const [, html] = form.mock.calls[0] as unknown as [string, string];
    expect(html).toContain('value="darkvision" checked');
    expect(html).toContain('value="vitality"');
    expect(html).toContain('<option value="Actor.b1" selected>Bo</option>');
    expect(html).toContain("Ann &lt;b&gt;");
    expect(html).toContain(`${M}.rests.charm.heroism.name`);
  });

  it("gives nothing when closed or when the answer isn't one offered", async () => {
    const world = fakeWorld();
    const q = { room: "Observatory", candidates, ticked: "Actor.a1" };
    expect(
      await askGift(q, world.port, () => Promise.resolve(null)),
    ).toBeNull();
    expect(
      await askGift(q, world.port, () =>
        Promise.resolve({ charm: "sanctum", target: "Actor.a1" }),
      ),
    ).toBeNull();
    expect(
      await askGift(q, world.port, () =>
        Promise.resolve({ charm: "heroism", target: "Actor.zz" }),
      ),
    ).toBeNull();
  });
});

describe("askTheater", () => {
  it("ticks the owner and reads the contributors and successes", async () => {
    // Arrange
    const world = fakeWorld();
    const form = vi.fn(() =>
      Promise.resolve({ "who-0": "Actor.a1", successes: "1" }),
    );

    // Act
    const picked = await askTheater(
      { room: "Theater", candidates, ticked: "Actor.a1" },
      world.port,
      form,
    );

    // Assert
    expect(picked).toEqual({ contributors: ["Actor.a1"], successes: 1 });
    const [, html] = form.mock.calls[0] as unknown as [string, string];
    expect(html).toContain('name="who-0" value="Actor.a1" checked');
    expect(html).toContain('name="who-1" value="Actor.b1">');
    expect(html).toContain('name="successes"');
  });

  it("refuses nobody ticked or more successes than contributors", async () => {
    const world = fakeWorld();
    const q = { room: "Theater", candidates, ticked: "Actor.a1" };
    const ask = (values: Record<string, string>) =>
      askTheater(q, world.port, () => Promise.resolve(values));
    expect(await ask({ successes: "0" })).toBeNull();
    expect(await ask({ "who-0": "Actor.a1", successes: "2" })).toBeNull();
    expect(await ask({ "who-0": "Actor.a1", successes: "x" })).toBeNull();
    expect(world.notices).toHaveLength(3);
  });
});
