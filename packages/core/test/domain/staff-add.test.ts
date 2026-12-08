import { describe, expect, it } from "vitest";
import { readStaffAdd } from "../../src/domain/staff-add.ts";

const ROOM = "aB3dE5gH7jK9mN1p";

describe("readStaffAdd", () => {
  it("reads a hire: only the facility", () => {
    const read = readStaffAdd({ characterUuid: "Actor.x", roomId: ROOM });

    expect(read).toEqual({ roomId: ROOM });
  });

  it("reads an NPC to add, from the world or a compendium", () => {
    const world = readStaffAdd({ roomId: ROOM, actorUuid: "Actor.abc123" });
    const pack = readStaffAdd({
      roomId: ROOM,
      actorUuid: "Compendium.dnd5e.actors24.Actor.mmGuard0000000",
    });

    expect(world).toEqual({ roomId: ROOM, actorUuid: "Actor.abc123" });
    expect(pack?.actorUuid).toBe(
      "Compendium.dnd5e.actors24.Actor.mmGuard0000000",
    );
  });

  it("refuses anything else", () => {
    const bad: unknown[] = [
      null,
      "x",
      [ROOM],
      {},
      { roomId: 7 },
      { roomId: "a.b" },
      { roomId: "x".repeat(65) },
      { roomId: ROOM, actorUuid: 5 },
      { roomId: ROOM, actorUuid: "Item.abc" },
      { roomId: ROOM, actorUuid: "Actor.abc.Item.def" },
      { roomId: ROOM, actorUuid: "Scene.a.Token.b.Actor.c" },
      { roomId: ROOM, actorUuid: `Actor.${"a".repeat(65)}` },
      { roomId: ROOM, actorUuid: "Compendium.a b.c.Actor.d" },
    ];

    expect(bad.map(readStaffAdd)).toEqual(bad.map(() => undefined));
  });
});
