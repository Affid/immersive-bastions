import { afterRedraw, eventForResult, eventForRoll } from "../domain/events.ts";
import type { EventKind } from "../domain/events.ts";
import type { FoundryPort } from "./port.ts";
import type { ModuleSettings } from "./settings.ts";

/** What drawing an event needs: the table setting and the dice. */
export interface DrawDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  readonly onError?: (error: unknown) => void;
}

interface Drawn {
  readonly roll: { readonly total: number };
  readonly results: readonly { readonly id: string }[];
}

interface DrawableTable {
  draw(options: object): Promise<Drawn>;
}

/**
 * Draws from the configured table when it is a RollTable whose result the
 * module knows (the DMG's ids); anything else, or a failed draw, falls
 * back to the module's own d100, so an event is never lost.
 */
export async function drawEvent(deps: DrawDeps): Promise<EventKind> {
  const uuid = deps.settings().eventTable;
  try {
    const found = uuid ? await deps.port.fromUuid(uuid) : null;
    const table = found as
      (Partial<DrawableTable> & { documentName?: unknown }) | null;
    if (
      table?.documentName === "RollTable" &&
      typeof table.draw === "function"
    ) {
      // While events wait for a GM, the table's card doesn't name them.
      const drawn = await table.draw({
        displayChat: true,
        ...(deps.settings().confirmEvents ? { messageMode: "gm" } : {}),
      });
      const kind = eventForResult(drawn.results[0]?.id ?? "");
      if (kind) return kind;
    }
  } catch (error: unknown) {
    deps.onError?.(error);
  }
  return eventForRoll((await deps.port.roll("1d100")).total);
}

/**
 * Extraordinary Opportunity's new roll (docs/PLAN.md 8.7): drawn again
 * while it comes up, at most MAX_REDRAWS times.
 */
export async function redrawEvent(deps: DrawDeps): Promise<EventKind> {
  for (let draws = 1; ; draws += 1) {
    const kind = afterRedraw(await drawEvent(deps), draws);
    if (kind) return kind;
  }
}
