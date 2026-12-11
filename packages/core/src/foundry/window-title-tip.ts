import { MODULE_ID } from "../constants.ts";
import type { HookBus } from "./completions.ts";

/**
 * A module window's long title ends in an ellipsis before the header's
 * buttons (docs/PLAN.md 13, item 356); its tooltip shows it whole, as text:
 * a title holds a name, and Foundry draws `data-tooltip` as HTML.
 */

interface TitledApp {
  readonly title?: string;
  readonly options?: { readonly classes?: readonly string[] };
  readonly window?: {
    readonly title?: {
      setAttribute(name: string, value: string): void;
    } | null;
  };
}

export function tipWindowTitles(hooks: HookBus): void {
  hooks.on("renderApplicationV2", (app: TitledApp) => {
    const title = app.window?.title;
    if (title && app.options?.classes?.includes(`${MODULE_ID}-window`))
      title.setAttribute("data-tooltip-text", app.title ?? "");
  });
}
