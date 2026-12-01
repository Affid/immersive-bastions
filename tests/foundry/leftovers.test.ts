import { describe, expect, it } from "vitest";
import { leftovers, type WorldRows } from "./leftovers.ts";

const world = (rows: Partial<WorldRows>): WorldRows => ({
  actors: [],
  messages: [],
  folders: [],
  ...rows,
});

describe("leftovers", () => {
  it("finds the module's actors whose character is gone, and keeps the rest", () => {
    // Arrange
    const rows = world({
      actors: [
        { id: "pc", uuid: "Actor.pc" },
        { id: "b1", uuid: "Actor.b1", ownerUuid: "Actor.pc" },
        { id: "b2", uuid: "Actor.b2", ownerUuid: "Actor.gone" },
        { id: "h2", uuid: "Actor.h2", ownerUuid: "Actor.gone" },
        // Not a world actor's uuid: it can't be checked, so it stays.
        { id: "b3", uuid: "Actor.b3", ownerUuid: "Compendium.x.y.Actor.z" },
      ],
    });

    // Act
    const found = leftovers(rows);

    // Assert
    expect(found.actors).toEqual(["b2", "h2"]);
  });

  it("finds bastion chat cards whose character is gone, never other messages", () => {
    const rows = world({
      actors: [{ id: "pc", uuid: "Actor.pc" }],
      messages: [
        { id: "m1", speakerActor: "gone", ours: true, bastionType: false },
        { id: "m2", speakerActor: "gone", ours: false, bastionType: true },
        { id: "m3", speakerActor: "gone", ours: false, bastionType: false },
        { id: "m4", speakerActor: "pc", ours: true, bastionType: true },
        { id: "m5", ours: true, bastionType: false, actorUuid: "Actor.gone" },
        { id: "m6", ours: true, bastionType: false, actorUuid: "Actor.pc" },
        { id: "m7", ours: false, bastionType: false },
      ],
    });

    expect(leftovers(rows).messages).toEqual(["m1", "m2", "m5"]);
  });

  it("finds the module's character folders left empty once the orphans go", () => {
    const rows = world({
      actors: [
        { id: "pc", uuid: "Actor.pc" },
        { id: "b2", uuid: "Actor.b2", ownerUuid: "Actor.gone", folder: "f2" },
        { id: "mine", uuid: "Actor.mine", folder: "f3" },
      ],
      folders: [
        { id: "root", root: true },
        { id: "f1", ownerUuid: "Actor.pc", parent: "root" },
        { id: "f2", ownerUuid: "Actor.gone", parent: "root" },
        // Something of someone else's was filed there: it stays.
        { id: "f3", ownerUuid: "Actor.gone", parent: "root" },
        { id: "f4", ownerUuid: "Actor.gone2", parent: "root" },
        { id: "f5", ownerUuid: "Actor.gone3", parent: "root" },
        { id: "f6", parent: "f5" },
        { id: "other" },
      ],
    });

    expect(leftovers(rows).folders).toEqual(["f2", "f4"]);
  });

  it("finds nothing in a clean world", () => {
    const found = leftovers(
      world({
        actors: [
          { id: "pc", uuid: "Actor.pc" },
          { id: "b1", uuid: "Actor.b1", ownerUuid: "Actor.pc", folder: "f1" },
        ],
        folders: [{ id: "f1", ownerUuid: "Actor.pc" }],
      }),
    );

    expect(found).toEqual({ actors: [], messages: [], folders: [] });
  });
});
