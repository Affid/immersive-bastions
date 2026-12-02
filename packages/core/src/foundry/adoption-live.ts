import type { ApplicationBase } from "./console-window.ts";
import type { AdoptionWindow, AdoptionWindowDeps } from "./adoption-window.ts";
import { liveGmWindow } from "./gm-window-live.ts";
import type { StartEnv } from "./start.ts";

/**
 * The adoption wizard over the running Foundry (docs/PLAN.md 8.10): its
 * opener and its button in the module's settings, set up at `init`. The
 * window comes from the `adoption` chunk, which only GMs' clients load.
 */
export type MakeAdoptionWindow = (
  base: ApplicationBase,
  deps: AdoptionWindowDeps,
) => AdoptionWindow;

/** Sets up the wizard; returns its opener, false where it can't open. */
export function liveAdoption(
  env: Pick<
    StartEnv,
    "port" | "isGM" | "onError" | "messages" | "askGm" | "canUserManage"
  >,
  failed: (error: unknown) => void,
  load: () => Promise<MakeAdoptionWindow>,
): () => boolean {
  return liveGmWindow(
    env.isGM,
    {
      port: env.port,
      messages: env.messages,
      canUserManage: env.canUserManage,
      askGm: env.askGm,
      onError: env.onError,
    },
    load,
    failed,
    { key: "adoptionMenu", icon: "fa-solid fa-clipboard-list" },
  );
}
