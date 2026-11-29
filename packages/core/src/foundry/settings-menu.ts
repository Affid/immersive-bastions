import { MODULE_ID } from "../constants.ts";
import type { ApplicationBase } from "./console-window.ts";

/**
 * A button in the module's settings that opens one of the GM's windows
 * (the slot table, the charm items). Foundry opens a settings menu with
 * `new menu.type()` and `render(true)`, and takes only an ApplicationV2
 * subclass as the type; this stand-in opens the real window through its
 * opener instead of drawing itself, so the window can stay in its own
 * chunk.
 */

/** Foundry's settings, where a menu is registered. */
export interface MenuRegistry {
  registerMenu(namespace: string, key: string, data: object): void;
}

/** What Foundry does with a menu's type. */
export type MenuType = new () => {
  render(options?: unknown): Promise<unknown>;
};

/** A subclass of Foundry's window class whose render only calls `open`. */
export function windowMenuType(
  base: ApplicationBase,
  open: () => boolean,
): MenuType {
  const Base = base as unknown as new () => object;
  return class ImmersiveBastionsWindowMenu extends Base {
    render(): Promise<this> {
      open();
      return Promise.resolve(this);
    }
  };
}

export interface WindowMenu {
  /** The menu's key; its texts are `settings.<key>.name`, `.label`, `.hint`. */
  readonly key: string;
  readonly icon: string;
  readonly open: () => boolean;
}

/** Adds the GM-only button; nothing before Foundry's window class is there. */
export function registerWindowMenu(
  registry: MenuRegistry,
  base: ApplicationBase | undefined,
  menu: WindowMenu,
): void {
  if (!base) return;
  const S = `${MODULE_ID}.settings.${menu.key}`;
  registry.registerMenu(MODULE_ID, menu.key, {
    name: `${S}.name`,
    label: `${S}.label`,
    hint: `${S}.hint`,
    icon: menu.icon,
    type: windowMenuType(base, menu.open),
    restricted: true,
  });
}
