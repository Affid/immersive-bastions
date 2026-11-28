import { describe, expect, it, vi } from "vitest";
import {
  registerSlotTableMenu,
  slotTableMenuType,
} from "../../src/foundry/slot-table-menu.ts";

const S = "immersive-bastions.settings.slotTableMenu";

/** Stands in for ApplicationV2: counts what it would draw. */
class FakeApplicationV2 {
  static drawn = 0;
  render(): Promise<this> {
    FakeApplicationV2.drawn += 1;
    return Promise.resolve(this);
  }
}

describe("slotTableMenuType", () => {
  it("is a window class whose render opens the slot table and draws nothing", async () => {
    // Arrange
    FakeApplicationV2.drawn = 0;
    const open = vi.fn(() => true);
    const Menu = slotTableMenuType(FakeApplicationV2, open);

    // Act: as Foundry's settings window opens a menu.
    const app = new Menu();
    const rendered = await app.render(true);

    // Assert
    expect(app).toBeInstanceOf(FakeApplicationV2);
    expect(rendered).toBe(app);
    expect(open).toHaveBeenCalledTimes(1);
    expect(FakeApplicationV2.drawn).toBe(0);
  });
});

describe("registerSlotTableMenu", () => {
  it("adds a Slot table button for GMs to the module's settings", async () => {
    // Arrange
    const registry = { registerMenu: vi.fn() };
    const open = vi.fn(() => true);

    // Act
    registerSlotTableMenu(registry, FakeApplicationV2, open);

    // Assert
    expect(registry.registerMenu).toHaveBeenCalledExactlyOnceWith(
      "immersive-bastions",
      "slotTableMenu",
      {
        name: `${S}.name`,
        label: `${S}.label`,
        hint: `${S}.hint`,
        icon: "fa-solid fa-table",
        type: expect.any(Function) as unknown,
        restricted: true,
      },
    );
    const data = registry.registerMenu.mock.calls[0]?.[2] as {
      type: new () => { render(force?: boolean): Promise<unknown> };
    };
    await new data.type().render(true);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("adds nothing before Foundry's window class is there", () => {
    const registry = { registerMenu: vi.fn() };

    registerSlotTableMenu(registry, undefined, () => true);

    expect(registry.registerMenu).not.toHaveBeenCalled();
  });
});
