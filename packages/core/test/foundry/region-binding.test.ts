import { describe, expect, it, vi } from "vitest";
import type { HookBus } from "../../src/foundry/completions.ts";
import {
  facilityOptions,
  installRegionBinding,
  seenLine,
} from "../../src/foundry/region-binding.ts";
import type { OverlayVisibility } from "../../src/foundry/rooms.ts";
import {
  characterWithFacility,
  FakeActor,
  FakeItem,
  fakeWorld,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

function setup(visibility: OverlayVisibility = "owners") {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  world.documents.set(facility.uuid, facility);
  const deps = { port: world.port, visibility: () => visibility };
  return { world, character, facility, deps };
}

describe("who sees a room's label, told to the GM", () => {
  it("says players don't see the label of a hidden region", () => {
    const { facility, deps } = setup();

    expect(seenLine({ hidden: true }, facility.uuid, deps)).toBe(
      `${M}.rooms.seen.hidden`,
    );
  });

  it("names the players who own the facility's character", () => {
    const { facility, deps } = setup();

    expect(seenLine({}, facility.uuid, deps)).toBe(
      `${M}.rooms.seen.owners ${JSON.stringify({ character: "Hero", names: "player1" })}`,
    );
  });

  it("says when no player owns the character", () => {
    const { character, facility, deps } = setup();
    Object.assign(character, { ownership: { default: 0, gm1: 3 } });

    expect(seenLine({}, facility.uuid, deps)).toBe(
      `${M}.rooms.seen.nobody ${JSON.stringify({ character: "Hero" })}`,
    );
  });

  it.each(["gm", "all"] as const)(
    "follows the setting when it is %s",
    (visibility) => {
      const { facility, deps } = setup(visibility);

      expect(seenLine({}, facility.uuid, deps)).toBe(
        `${M}.rooms.seen.${visibility}`,
      );
    },
  );

  it("says when the linked facility is gone", () => {
    const { deps } = setup();

    expect(seenLine({}, "Actor.x.Item.gone", deps)).toBe(
      `${M}.rooms.seen.gone`,
    );
  });

  describe("on a scene with levels", () => {
    const levels = new Map([
      ["g", { name: "Ground" }],
      ["up", { name: "Upstairs" }],
    ]);
    const on = (...ids: string[]) => ({
      levels: new Set(ids),
      parent: { levels },
    });
    const owners = `${M}.rooms.seen.owners ${JSON.stringify({ character: "Hero", names: "player1" })}`;

    it("says which levels a region shows on, when not all", () => {
      const { facility, deps } = setup();

      expect(seenLine(on("up"), facility.uuid, deps)).toBe(
        `${M}.rooms.seen.levels ${JSON.stringify({ levels: "Upstairs" })} ${owners}`,
      );
    });

    it.each([[[]], [["g", "up"]]])(
      "says nothing of levels for a region on all of them (%j)",
      (ids) => {
        const { facility, deps } = setup();

        expect(seenLine(on(...ids), facility.uuid, deps)).toBe(owners);
      },
    );

    it("says when the region is on none of the scene's levels", () => {
      const { facility, deps } = setup();

      expect(seenLine(on("gone"), facility.uuid, deps)).toBe(
        `${M}.rooms.seen.noLevel`,
      );
    });

    it("says only that a hidden region is hidden", () => {
      const { facility, deps } = setup();

      expect(seenLine({ ...on("up"), hidden: true }, facility.uuid, deps)).toBe(
        `${M}.rooms.seen.hidden`,
      );
    });
  });

  it("says nothing for a region that isn't a room", () => {
    const { deps } = setup();

    expect(seenLine({ hidden: true }, "", deps)).toBe("");
  });
});

function twin(world: FakeWorld, folder?: { id: string; name: string }) {
  const actor = new FakeActor({
    name: "Hero",
    type: "character",
    ...(folder ? { folder } : {}),
  });
  world.actors.push(actor);
  return {
    actor,
    facility: actor.addItem({ name: "Smithy", type: "facility" }),
  };
}

describe("the facility list", () => {
  it("tells same-named characters apart by their folders", () => {
    // Arrange
    const { world, character, facility } = setup();
    Object.assign(character, { folder: { id: "f1", name: "Party" } });
    const other = twin(world, { id: "f2", name: "Retired" });

    // Act
    const labels = facilityOptions(world.port).map((o) => o.label);

    // Assert
    expect(labels).toEqual(["Hero (Party): Smithy", "Hero (Retired): Smithy"]);
    expect(facilityOptions(world.port)[1]?.uuid).toBe(other.facility.uuid);
    expect(facilityOptions(world.port)[0]?.uuid).toBe(facility.uuid);
  });

  it("tells them apart by id when their folders don't", () => {
    const { world, character } = setup();
    const other = twin(world);

    const labels = facilityOptions(world.port).map((o) => o.label);

    expect(labels).toEqual([
      `Hero (${character.id}): Smithy`,
      `Hero (${other.actor.id}): Smithy`,
    ]);
  });
});

/** Just enough of the region configuration's DOM for the field. */
class FakeNode {
  html = "";
  textContent = "";
  value = "";
  removed = false;
  readonly listeners = new Map<string, (event: unknown) => void>();
  readonly found = new Map<string, FakeNode>();
  querySelector(selector: string): FakeNode | null {
    return this.found.get(selector) ?? null;
  }
  insertAdjacentHTML(_where: string, html: string): void {
    this.html += html;
  }
  addEventListener(event: string, fn: (event: unknown) => void): void {
    this.listeners.set(event, fn);
  }
  remove(): void {
    this.removed = true;
  }
}

describe("the Bastion room field", () => {
  function render(region: FakeItem, world: FakeWorld) {
    const hooks: [string, (...args: never[]) => unknown][] = [];
    const bus: HookBus = {
      on: (hook, fn) => (hooks.push([hook, fn]), 1),
    };
    installRegionBinding(bus, {
      port: world.port,
      isGM: () => true,
      visibility: () => "owners",
      onError: vi.fn(),
    });
    const tab = new FakeNode();
    const select = new FakeNode();
    const line = new FakeNode();
    tab.found.set("[data-ib-room]", select);
    tab.found.set("[data-ib-seen]", line);
    const element = { querySelector: () => tab };
    hooks.find(([hook]) => hook === "renderRegionConfig")?.[1](
      { document: region } as never,
      element as never,
    );
    return { tab, select, line };
  }

  it("shows who sees the label, and updates it when the choice changes", () => {
    // Arrange
    const { world, facility } = setup();
    const region = new FakeItem({ name: "Forge", flags: {} });
    const { tab, select, line } = render(region, world);

    // Act
    select.value = facility.uuid;
    select.listeners.get("change")?.({ currentTarget: select });

    // Assert
    expect(tab.html).toContain("data-ib-seen");
    expect(line.textContent).toContain(`${M}.rooms.seen.owners`);
    expect(region.getFlag(M, "facilityUuid")).toBe(facility.uuid);
  });
});
