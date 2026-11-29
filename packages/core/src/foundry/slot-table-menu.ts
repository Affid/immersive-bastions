import type { ApplicationBase } from "./console-window.ts";
import {
  registerWindowMenu,
  windowMenuType,
  type MenuRegistry,
  type MenuType,
} from "./settings-menu.ts";

/** The "Slot table" button in the module's settings (docs/PLAN.md 8.4). */
export type { MenuRegistry, MenuType } from "./settings-menu.ts";

export function slotTableMenuType(
  base: ApplicationBase,
  open: () => boolean,
): MenuType {
  return windowMenuType(base, open);
}

export function registerSlotTableMenu(
  registry: MenuRegistry,
  base: ApplicationBase | undefined,
  open: () => boolean,
): void {
  registerWindowMenu(registry, base, {
    key: "slotTableMenu",
    icon: "fa-solid fa-table",
    open,
  });
}
