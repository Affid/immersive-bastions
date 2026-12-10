import { describe, expect, it, vi } from "vitest";
import {
  drawLine,
  regionFields,
  wireDraw,
  type DrawDeps,
} from "../../src/foundry/room-draw.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, FakeActor, fakeWorld } from "../fakes.ts";

const D = "immersive-bastions.draw";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

function setup(isGM = true, viewed = true) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  const library = character.addItem({
    name: "Library",
    type: "facility",
    system: {
      type: { value: "special", subtype: "library" },
      progress: { value: 0, max: null, order: "", paid: false },
      disabled: false,
    },
  });
  const drawRooms = vi.fn();
  const deps: DrawDeps = {
    isGM: () => isGM,
    boundRegions: (uuid) =>
      uuid === facility.uuid
        ? [
            { uuid: "Scene.k.Region.1", scene: "Keep" },
            { uuid: "Scene.c.Region.2", scene: "Cellar" },
          ]
        : [],
    viewedScene: () =>
      viewed ? { name: "Keep", bound: new Set([facility.uuid]) } : undefined,
    drawRooms,
  };
  return { character, facility, library, deps, drawRooms };
}

/** A panel whose click handlers the test calls with a button's dataset. */
function panel() {
  const handlers: ((event: object) => void)[] = [];
  return {
    element: {
      addEventListener: (_type: string, fn: (event: object) => void) => {
        handlers.push(fn);
      },
    } as unknown as Element,
    click(dataset: Record<string, string> | null) {
      const button = dataset ? { dataset } : null;
      for (const fn of handlers) fn({ target: { closest: () => button } });
    },
  };
}

describe("regionFields", () => {
  it("tells the GM where the facility is and that it can be drawn here", () => {
    // Arrange
    const { facility, deps } = setup();

    // Act
    const fields = regionFields(facility as unknown as FacilityItem, deps, l);

    // Assert
    expect(fields).toEqual({
      regions: deps.boundRegions(facility.uuid),
      map: `${D}.place.on{"scenes":"Keep, Cellar"}`,
      draw: true,
    });
  });

  it("says a facility isn't on the viewed scene yet", () => {
    const { library, deps } = setup();

    const fields = regionFields(library as unknown as FacilityItem, deps, l);

    expect(fields.map).toBe(`${D}.place.notHere{"scene":"Keep"}`);
  });

  it("offers no drawing without a viewed scene, and nothing to players", () => {
    // Arrange
    const noScene = setup(true, false);
    const player = setup(false);

    // Act
    const gm = regionFields(
      noScene.facility as unknown as FacilityItem,
      noScene.deps,
      l,
    );
    const theirs = regionFields(
      player.facility as unknown as FacilityItem,
      player.deps,
      l,
    );

    // Assert
    expect(gm.draw).toBeUndefined();
    expect(gm.map).toBe(`${D}.place.on{"scenes":"Keep, Cellar"}`);
    expect(theirs).toEqual({
      regions: player.deps.boundRegions(player.facility.uuid),
    });
  });
});

describe("drawLine", () => {
  it("counts the GM's facilities not drawn on the viewed scene", () => {
    const { character, deps } = setup();

    const html = drawLine(character, deps, l);

    expect(html).toContain("data-ib-room-draw-all");
    expect(html).toContain(
      `${D}.undrawnOne{&quot;scene&quot;:&quot;Keep&quot;,&quot;total&quot;:&quot;2&quot;}`,
    );
  });

  it("asks the GM to view a scene when none is", () => {
    const { character, deps } = setup(true, false);

    expect(drawLine(character, deps, l)).toContain(`${D}.noScene`);
  });

  it("shows players nothing, nor a character without facilities", () => {
    // Arrange
    const player = setup(false);
    const gm = setup();
    const empty = new FakeActor({ name: "New", type: "character" });

    // Act and assert
    expect(drawLine(player.character, player.deps, l)).toBe("");
    expect(drawLine(empty, gm.deps, l)).toBe("");
  });
});

describe("wireDraw", () => {
  it("draws the one facility, or every one not drawn on the scene", () => {
    // Arrange
    const { character, facility, library, deps, drawRooms } = setup();
    const p = panel();
    wireDraw(p.element, character, deps);

    // Act
    p.click({ ibRoomDraw: facility.id });
    p.click({ ibRoomDrawAll: "" });
    p.click({ ibRoomDraw: "missing" });
    p.click(null);

    // Assert
    expect(drawRooms.mock.calls).toEqual([
      [[{ uuid: facility.uuid, name: "Smithy" }], undefined],
      [[{ uuid: library.uuid, name: "Library" }], undefined],
    ]);
  });

  it("hands over the window the drawing starts from", () => {
    // Arrange
    const { character, facility, deps, drawRooms } = setup();
    const p = panel();
    const window = { render: vi.fn(), minimize: vi.fn() };
    wireDraw(p.element, character, deps, window);

    // Act
    p.click({ ibRoomDraw: facility.id });

    // Assert
    expect(drawRooms).toHaveBeenCalledWith(
      [{ uuid: facility.uuid, name: "Smithy" }],
      window,
    );
  });

  it("draws nothing for a player", () => {
    // Arrange
    const { character, facility, deps, drawRooms } = setup(false);
    const p = panel();
    wireDraw(p.element, character, deps);

    // Act
    p.click({ ibRoomDraw: facility.id });

    // Assert
    expect(drawRooms).not.toHaveBeenCalled();
  });
});
