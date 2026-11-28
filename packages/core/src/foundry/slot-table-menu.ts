import { MODULE_ID } from "../constants.ts";
import type { ApplicationBase } from "./console-window.ts";

/**
 * The "Slot table" button in the module's settings (docs/PLAN.md 8.4).
 * Foundry opens a settings menu with `new menu.type()` and `render(true)`,
 * and takes only an ApplicationV2 subclass as the type; this stand-in
 * opens the real window through its opener instead of drawing itself, so
 * the window can stay in its own chunk.
 */

/** Foundry's settings, where a menu is registered. */
export interface MenuRegistry {
  registerMenu(namespace: string, key: string, data: object): void;
}

/** What Foundry does with a menu's type. */
export type MenuType = new () => {
  render(options?: unknown): Promise<unknown>;
};

const S = `${MODULE_ID}.settings.slotTableMenu`;

/** A subclass of Foundry's window class whose render only calls `open`. */
export function slotTableMenuType(
  base: ApplicationBase,
  open: () => boolean,
): MenuType {
  const Base = base as unknown as new () => object;
  return class ImmersiveBastionsSlotTableMenu extends Base {
    render(): Promise<this> {
      open();
      return Promise.resolve(this);
    }
  };
}

/** Adds the GM-only button; nothing before Foundry's window class is there. */
export function registerSlotTableMenu(
  registry: MenuRegistry,
  base: ApplicationBase | undefined,
  open: () => boolean,
): void {
  if (!base) return;
  registry.registerMenu(MODULE_ID, "slotTableMenu", {
    name: `${S}.name`,
    label: `${S}.label`,
    hint: `${S}.hint`,
    icon: "fa-solid fa-table",
    type: slotTableMenuType(base, open),
    restricted: true,
  });
}
