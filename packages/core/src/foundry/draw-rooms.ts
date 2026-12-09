import type { BannerHost } from "./draw-banner.ts";
import {
  createDrawMode,
  type DrawCanvas,
  type DrawControls,
  type DrawEnv,
  type DrawHooks,
  type DrawMode,
  type DrawRules,
  type KeyPress,
} from "./draw-mode.ts";

/**
 * The drawing mode's chunk (docs/PLAN-PLAY-FIXES.md 8), which only a GM's
 * client loads, on the first press of a Draw button on the Bastion
 * window's Facilities tab: the mode over the running Foundry.
 */

type KeyListener = (event: KeyPress) => void;

interface LiveGlobals {
  readonly Hooks: DrawHooks;
  readonly canvas?: DrawCanvas;
  readonly ui?: { readonly controls?: DrawControls };
  readonly document: {
    getElementById(id: string): BannerHost | null;
    readonly body: BannerHost;
  };
  addEventListener(type: "keydown", fn: KeyListener, capture: boolean): void;
  removeEventListener(type: "keydown", fn: KeyListener, capture: boolean): void;
}

/** Foundry's top-centre area over the canvas, where the banner goes. */
const TOP = "ui-top";

/** The mode, given the port and the rules the window's chunk hands over. */
export type MakeDrawMode = (
  deps: Pick<DrawEnv, "port" | "isGM"> & DrawRules,
) => DrawMode;

export const makeDrawMode: MakeDrawMode = (deps) => {
  const g = globalThis as unknown as LiveGlobals;
  return createDrawMode({
    ...deps,
    hooks: g.Hooks,
    canvas: () => g.canvas,
    controls: () => g.ui?.controls,
    host: () => g.document.getElementById(TOP) ?? g.document.body,
    listenKeys: (fn) => {
      // Captured before Foundry's own listener on the window, and only
      // while drawing.
      g.addEventListener("keydown", fn, true);
      return () => {
        g.removeEventListener("keydown", fn, true);
      };
    },
  });
};
