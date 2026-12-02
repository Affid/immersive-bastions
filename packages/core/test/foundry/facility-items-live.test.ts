import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FACILITY_ITEMS_MENU,
  liveFacilityItems,
} from "../../src/foundry/facility-items-live.ts";
import { fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

class FakeBase {
  render(): Promise<this> {
    return Promise.resolve(this);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("liveFacilityItems", () => {
  it("adds a GM-only settings button that opens the facility maker", async () => {
    // Arrange
    const registerMenu = vi.fn();
    vi.stubGlobal("game", { settings: { registerMenu } });
    vi.stubGlobal("foundry", {
      applications: { api: { ApplicationV2: FakeBase } },
    });
    const open = vi.fn();
    const load = vi.fn(() => Promise.resolve(() => ({ open })));
    const world = fakeWorld();

    // Act
    const opener = liveFacilityItems(
      { port: world.port, isGM: () => true, onError: vi.fn() },
      vi.fn(),
      load,
    );
    const menu = registerMenu.mock.calls[0] as [
      string,
      string,
      { type: new () => { render(): Promise<unknown> }; restricted: boolean },
    ];
    await new menu[2].type().render();
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Assert
    expect(menu[0]).toBe(M);
    expect(menu[1]).toBe(FACILITY_ITEMS_MENU);
    expect(menu[2].restricted).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
    expect(typeof opener).toBe("function");
  });

  it("opens nothing for a player", () => {
    // Arrange
    vi.stubGlobal("game", { settings: { registerMenu: vi.fn() } });
    vi.stubGlobal("foundry", {
      applications: { api: { ApplicationV2: FakeBase } },
    });
    const load = vi.fn();

    // Act
    const opener = liveFacilityItems(
      { port: fakeWorld().port, isGM: () => false, onError: vi.fn() },
      vi.fn(),
      load,
    );

    // Assert
    expect(opener()).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });
});
