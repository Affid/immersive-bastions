import { describe, expect, it } from "vitest";
import { leftovers, type WorldRows } from "./leftovers.ts";

/** When the suite started; rows made at `NEW` came after it. */
const SINCE = 1000;
const NEW = 2000;
const OLD = 500;

const world = (rows: Partial<WorldRows>): WorldRows => ({
  actors: [{ id: "pc", uuid: "Actor.pc", createdTime: OLD }],
  messages: [],
  folders: [],
  ...rows,
});

describe("leftovers", () => {
  it("finds the module's actors made in the run whose character is gone", () => {
    // Arrange
    const rows = world({
      actors: [
        { id: "pc", uuid: "Actor.pc", createdTime: OLD },
        { id: "b1", uuid: "Actor.b1", ownerUuid: "Actor.pc", createdTime: NEW },
        {
          id: "b2",
          uuid: "Actor.b2",
          ownerUuid: "Actor.gone",
          createdTime: NEW,
        },
        {
          id: "h2",
          uuid: "Actor.h2",
          ownerUuid: "Actor.gone",
          createdTime: NEW,
        },
        // Not a world actor's uuid: it can't be checked, so it stays.
        {
          id: "b3",
          uuid: "Actor.b3",
          ownerUuid: "Compendium.x.y.Actor.z",
          createdTime: NEW,
        },
      ],
    });

    // Act
    const found = leftovers(rows, SINCE);

    // Assert
    expect(found.actors).toEqual(["b2", "h2"]);
  });

  it("finds bastion chat cards made in the run whose character is gone, never other messages", () => {
    const rows = world({
      messages: [
        { id: "m1", speakerActor: "gone", ours: true, bastionType: false },
        { id: "m2", speakerActor: "gone", ours: false, bastionType: true },
        { id: "m3", speakerActor: "gone", ours: false, bastionType: false },
        { id: "m4", speakerActor: "pc", ours: true, bastionType: true },
        { id: "m5", ours: true, bastionType: false, actorUuid: "Actor.gone" },
        { id: "m6", ours: true, bastionType: false, actorUuid: "Actor.pc" },
        { id: "m7", ours: false, bastionType: false },
      ].map((m) => ({ ...m, createdTime: NEW })),
    });

    expect(leftovers(rows, SINCE).messages).toEqual(["m1", "m2", "m5"]);
  });

  it("finds the module's character folders made in the run, left empty once the orphans go", () => {
    const rows = world({
      actors: [
        { id: "pc", uuid: "Actor.pc", createdTime: OLD },
        {
          id: "b2",
          uuid: "Actor.b2",
          ownerUuid: "Actor.gone",
          folder: "f2",
          createdTime: NEW,
        },
        { id: "mine", uuid: "Actor.mine", folder: "f3", createdTime: NEW },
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
      ].map((f) => ({ ...f, createdTime: NEW })),
    });

    expect(leftovers(rows, SINCE).folders).toEqual(["f2", "f4"]);
  });

  it("leaves alone whatever was made before the suite started, such as the owner's own", () => {
    // Arrange: a character the owner deleted by hand, with its bastion,
    // folder and cards still there
    const rows = world({
      actors: [
        { id: "pc", uuid: "Actor.pc", createdTime: OLD },
        {
          id: "b9",
          uuid: "Actor.b9",
          ownerUuid: "Actor.mine",
          createdTime: OLD,
        },
      ],
      messages: [
        {
          id: "m9",
          speakerActor: "mine",
          ours: true,
          bastionType: true,
          createdTime: OLD,
        },
        { id: "m8", speakerActor: "mine", ours: true, bastionType: true },
      ],
      folders: [{ id: "f9", ownerUuid: "Actor.mine", createdTime: OLD }],
    });

    // Act
    const found = leftovers(rows, SINCE);

    // Assert: nothing, not even a row without a time
    expect(found).toEqual({ actors: [], messages: [], folders: [] });
  });

  it("does nothing when it read no actors, as when the world hadn't loaded", () => {
    const found = leftovers(
      {
        actors: [],
        messages: [
          {
            id: "m1",
            speakerActor: "gone",
            ours: true,
            bastionType: true,
            createdTime: NEW,
          },
        ],
        folders: [{ id: "f1", ownerUuid: "Actor.gone", createdTime: NEW }],
      },
      SINCE,
    );

    expect(found).toEqual({ actors: [], messages: [], folders: [] });
  });

  it("finds nothing in a clean world", () => {
    const found = leftovers(
      world({
        actors: [
          { id: "pc", uuid: "Actor.pc", createdTime: OLD },
          {
            id: "b1",
            uuid: "Actor.b1",
            ownerUuid: "Actor.pc",
            folder: "f1",
            createdTime: NEW,
          },
        ],
        folders: [{ id: "f1", ownerUuid: "Actor.pc", createdTime: NEW }],
      }),
      SINCE,
    );

    expect(found).toEqual({ actors: [], messages: [], folders: [] });
  });
});
