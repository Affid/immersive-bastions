import { describe, expect, it, vi } from "vitest";
import {
  drawRooms,
  roomLabel,
  type CanvasLike,
} from "../../src/foundry/map-overlay.ts";
import {
  bindingFieldHtml,
  facilityOptions,
} from "../../src/foundry/region-binding.ts";
import {
  roomModels,
  type RoomDeps,
  type SceneDocument,
} from "../../src/foundry/rooms.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeItem,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

function region(
  id: string,
  facilityUuid?: string,
  center = { x: 100, y: 200 },
) {
  const doc = new FakeItem({
    _id: id,
    name: id,
    flags: facilityUuid ? { [M]: { facilityUuid } } : {},
  });
  return Object.assign(doc, { object: { center } });
}

function setup(
  visibility: "gm" | "owners" | "all" = "owners",
  gm = false,
  owner = false,
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 2, max: 7, order: "craft", paid: false },
  });
  world.documents.set(facility.uuid, facility);
  const scene: SceneDocument = {
    id: "s",
    uuid: "Scene.s",
    regions: { contents: [region("r1", facility.uuid), region("r2")] },
  };
  const deps: RoomDeps = {
    port: world.port,
    visibility: () => visibility,
    isGM: () => gm,
    isOwner: () => owner,
  };
  return { world, character, facility, scene, deps };
}

describe("roomModels", () => {
  it("lists regions bound to facilities, with their state", () => {
    const { scene, deps, facility } = setup("owners", false, true);

    const rooms = roomModels(scene, deps);

    expect(rooms).toHaveLength(1);
    expect(rooms[0]).toMatchObject({
      regionId: "r1",
      facilityUuid: facility.uuid,
      facilityName: "Smithy",
      ownerName: "Hero",
      state: { status: "working", order: "craft", daysLeft: 5 },
      visible: true,
      center: { x: 100, y: 200 },
    });
  });

  it.each([
    ["gm", false, true, false],
    ["owners", false, false, false],
    ["owners", true, false, true],
    ["all", false, false, true],
  ] as const)(
    "with %s visibility, a GM %s and an owner %s sees it: %s",
    (visibility, gm, owner, seen) => {
      const { scene, deps } = setup(visibility, gm, owner);

      expect(roomModels(scene, deps)[0]?.visible).toBe(seen);
    },
  );
});

describe("the region binding field", () => {
  it("lists every character's facilities", async () => {
    const { world, character, facility } = setup();
    await ensureStorage(world, character);

    expect(facilityOptions(world.port)).toEqual([
      { uuid: facility.uuid, label: "Hero: Smithy" },
    ]);
  });

  it("selects the current facility and escapes names", () => {
    const html = bindingFieldHtml(
      [{ uuid: "Actor.a.Item.b", label: "<Hero>: Forge" }],
      "Actor.a.Item.b",
      (k) => k,
    );

    expect(html).toContain('value="Actor.a.Item.b" selected');
    expect(html).toContain("&lt;Hero&gt;: Forge");
  });
});

describe("the map overlay", () => {
  class FakeObject {
    name: string | null = null;
    x = 0;
    y = 0;
    width = 100;
    height = 20;
    children: FakeObject[] = [];
    handlers = new Map<string, () => void>();
    addChild(...children: FakeObject[]) {
      this.children.push(...children);
    }
    removeChild(child: FakeObject) {
      this.children = this.children.filter((c) => c !== child);
    }
    getChildByName(name: string) {
      return this.children.find((c) => c.name === name) ?? null;
    }
    destroyed = false;
    destroy() {
      this.destroyed = true;
    }
    on(event: string, fn: () => void) {
      this.handlers.set(event, fn);
    }
    beginFill() {
      return this;
    }
    drawRoundedRect() {
      return this;
    }
    endFill() {
      return this;
    }
  }
  class FakeText extends FakeObject {
    readonly text: string;
    constructor(text: string) {
      super();
      this.text = text;
    }
  }
  const pixi = { Container: FakeObject, Graphics: FakeObject, Text: FakeText };

  it("labels each visible room, and draws it again without duplicates", () => {
    // Arrange
    const { world, scene } = setup("all");
    const layer = new FakeObject();
    const canvas = {
      ready: true,
      scene,
      interface: layer,
    } as unknown as CanvasLike;
    const deps = {
      port: world.port,
      visibility: () => "all" as const,
      isGM: () => false,
      isOwner: () => false,
      canvas: () => canvas,
      pixi: () => pixi as never,
      onError: vi.fn(),
    };

    // Act
    drawRooms(deps);
    drawRooms(deps);

    // Assert
    expect(layer.children).toHaveLength(1);
    const rooms = layer.children[0]?.children ?? [];
    expect(rooms).toHaveLength(1);
    const text = rooms[0]?.children.find((c) => c instanceof FakeText);
    expect(text?.text).toContain("Smithy");
  });

  it("does nothing without a drawn canvas", () => {
    const { world } = setup("all");

    expect(() => {
      drawRooms({
        port: world.port,
        visibility: () => "all",
        isGM: () => true,
        isOwner: () => true,
        canvas: () => undefined,
        pixi: () => undefined,
        onError: vi.fn(),
      });
    }).not.toThrow();
  });

  it("writes what a room is doing", () => {
    const label = roomLabel(
      {
        regionId: "r",
        facilityUuid: "f",
        facilityName: "Smithy",
        ownerName: "Hero",
        visible: true,
        state: { status: "awaiting", order: "craft", fraction: 0, daysLeft: 7 },
      },
      (k) => k.split(".").pop() ?? k,
    );

    expect(label).toBe("$ Smithy: awaiting");
  });
});
