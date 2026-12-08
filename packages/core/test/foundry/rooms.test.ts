import { describe, expect, it, vi } from "vitest";
import { ensureRoomContainer } from "../../src/foundry/bastion-actor.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  drawRooms,
  installMapOverlay,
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
  bounds = { x: 0, y: 50, width: 200, height: 300 },
  viewed = true,
) {
  const doc = new FakeItem({
    _id: id,
    name: id,
    flags: facilityUuid ? { [M]: { facilityUuid } } : {},
  });
  return Object.assign(doc, { bounds, viewed });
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
      width: 200,
    });
  });

  it("places a room on another level of the scene nowhere", () => {
    const { scene, deps } = setup("all");
    Object.assign(scene.regions.contents[0] ?? {}, { viewed: false });

    const room = roomModels(scene, deps)[0];

    expect(room?.visible).toBe(true);
    expect(room?.center).toBeUndefined();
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

describe("a hidden region", () => {
  it("stays hidden from players, label and all", () => {
    const { scene, deps } = setup("all", false, true);
    Object.assign(scene.regions.contents[0] ?? {}, { hidden: true });

    expect(roomModels(scene, deps)[0]?.visible).toBe(false);
    expect(roomModels(scene, { ...deps, isGM: () => true })[0]?.visible).toBe(
      true,
    );
  });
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

  it("offers the room's presets once the region is a room", () => {
    const options = [{ uuid: "Actor.a.Item.b", label: "Hero: Forge" }];

    expect(
      bindingFieldHtml(options, "Actor.a.Item.b", (k) => k, true),
    ).toContain("data-ib-presets");
    expect(bindingFieldHtml(options, "", (k) => k, true)).not.toContain(
      "data-ib-presets",
    );
    expect(bindingFieldHtml(options, "Actor.a.Item.b", (k) => k)).not.toContain(
      "data-ib-presets",
    );
  });
});

describe("the map overlay", () => {
  class FakeObject {
    name: string | null = null;
    zIndex = 0;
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
    readonly rects: number[][] = [];
    drawRoundedRect(...args: number[]) {
      this.rects.push(args);
      return this;
    }
    endFill() {
      return this;
    }
  }
  class FakeText extends FakeObject {
    readonly text: string;
    readonly style: { wordWrapWidth?: number };
    constructor(text: string, style: { wordWrapWidth?: number } = {}) {
      super();
      this.text = text;
      this.style = style;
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

  it("draws above the interaction layers and opens storage on a click", async () => {
    // Arrange
    const { world, character, facility, scene } = setup("all");
    const storage = await ensureStorage(world, character);
    const container = await ensureRoomContainer(
      storage,
      facility as unknown as FacilityItem,
    );
    const render = vi.fn();
    Object.assign(container, { sheet: { render } });
    const layer = new FakeObject();
    const canvas = {
      ready: true,
      scene,
      interface: layer,
    } as unknown as CanvasLike;
    const base = {
      port: world.port,
      visibility: () => "all" as const,
      isGM: () => false,
      canvas: () => canvas,
      pixi: () => pixi as never,
      onError: vi.fn(),
    };

    // Act: a stranger clicks, then the owner
    drawRooms({ ...base, isOwner: () => false });
    layer.children[0]?.children[0]?.handlers.get("pointertap")?.();
    drawRooms({ ...base, isOwner: () => true });
    layer.children[0]?.children[0]?.handlers.get("pointertap")?.();

    // Assert
    expect(layer.children[0]?.zIndex).toBeGreaterThan(1000);
    expect(render).toHaveBeenCalledOnce();
  });

  it("opens the room's card in the Bastion window when it has no storage", async () => {
    // Arrange: a room that never had a delivery, so no container
    const { world, character, facility, scene } = setup("all");
    await ensureStorage(world, character);
    const openBastion = vi.fn(() => true);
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
      isOwner: () => true,
      canvas: () => canvas,
      pixi: () => pixi as never,
      onError: vi.fn(),
      openBastion,
    };
    drawRooms(deps);

    // Act
    layer.children[0]?.children[0]?.handlers.get("pointertap")?.();

    // Assert
    expect(openBastion).toHaveBeenCalledWith(
      character.uuid,
      "facilities",
      facility.id,
    );
  });

  it("opens nothing for someone who isn't its owner or a GM", async () => {
    // Arrange
    const { world, character, scene } = setup("all");
    await ensureStorage(world, character);
    const openBastion = vi.fn(() => true);
    const layer = new FakeObject();
    const canvas = {
      ready: true,
      scene,
      interface: layer,
    } as unknown as CanvasLike;
    drawRooms({
      port: world.port,
      visibility: () => "all" as const,
      isGM: () => false,
      isOwner: () => false,
      canvas: () => canvas,
      pixi: () => pixi,
      onError: vi.fn(),
      openBastion,
    });

    // Act
    layer.children[0]?.children[0]?.handlers.get("pointertap")?.();

    // Assert
    expect(openBastion).not.toHaveBeenCalled();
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

  it.each([
    [80, 120],
    [160, 160],
    [600, 220],
  ])("makes a room %i px wide a label %i px wide", (room, label) => {
    // Arrange
    const { world, scene } = setup("all");
    Object.assign(scene.regions.contents[0] ?? {}, {
      bounds: { x: 1000, y: 0, width: room, height: 100 },
    });
    const layer = new FakeObject();
    const canvas = { ready: true, scene, interface: layer };

    // Act
    drawRooms({
      port: world.port,
      visibility: () => "all",
      isGM: () => false,
      isOwner: () => false,
      canvas: () => canvas,
      pixi: () => pixi,
      onError: vi.fn(),
    });

    // Assert
    const box = layer.children[0]?.children[0];
    const [back] = box?.children ?? [];
    const text = box?.children.find((c) => c instanceof FakeText);
    expect(back?.rects[0]?.[2]).toBe(label);
    expect(text?.style.wordWrapWidth).toBe(label - 12);
    expect(box?.x).toBe(1000 + room / 2 - label / 2);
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

describe("when the overlay redraws", () => {
  type Listener = (...args: unknown[]) => unknown;

  function setupOverlay() {
    vi.useFakeTimers();
    const listeners = new Map<string, Listener>();
    const canvas = vi.fn(() => undefined);
    installMapOverlay(
      { on: (hook, fn) => (listeners.set(hook, fn as Listener), 1) },
      {
        port: fakeWorld().port,
        visibility: () => "all",
        isGM: () => true,
        isOwner: () => true,
        canvas,
        pixi: () => undefined,
        onError: vi.fn(),
      },
    );
    const fire = (hook: string, ...args: unknown[]) => {
      listeners.get(hook)?.(...args);
      vi.advanceTimersByTime(60);
    };
    return { canvas, fire };
  }

  it("redraws for changes a label shows", () => {
    const { canvas, fire } = setupOverlay();
    const facility = { type: "facility" };

    fire("canvasReady");
    fire("updateItem", facility, { system: { progress: { value: 2 } } });
    fire("updateItem", facility, { name: "Forge" });
    fire("createItem", facility);
    fire("deleteItem", facility);
    fire(
      "updateActor",
      {},
      { flags: { "immersive-bastions": { turnRecord: {} } } },
    );
    fire("updateSetting", { key: "immersive-bastions.overlayVisibility" });
    fire("drawRegion", {});
    fire("destroyRegion", {});

    expect(canvas).toHaveBeenCalledTimes(9);
    vi.useRealTimers();
  });

  it("ignores changes a label doesn't show", () => {
    const { canvas, fire } = setupOverlay();

    fire("updateItem", { type: "weapon" }, { system: { quantity: 2 } });
    fire("updateItem", { type: "facility" }, { system: { description: "x" } });
    fire("createItem", { type: "loot" });
    fire("deleteItem", { type: "loot" });
    fire("updateActor", {}, { system: { attributes: { hp: 3 } } });
    fire("updateSetting", { key: "core.sound" });

    expect(canvas).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
