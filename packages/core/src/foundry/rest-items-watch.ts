import { MODULE_ID } from "../constants.ts";
import type { HookBus } from "./completions.ts";
import { FLAG } from "./flags.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { FoundryPort } from "./port.ts";
import type { ChatMessageDocument, ItemDocument } from "./types.ts";

/**
 * Watches the charms and Theater dice the module gave (docs/PLAN.md 8.6,
 * M6 part 3): on the active GM's client, one is removed a little after
 * its last use is spent (so dnd5e finishes the use first), and ended ones
 * are swept when time passes and at startup. The work is in the GM's
 * chunk.
 */
export interface RestItemWatchDeps {
  readonly hooks: HookBus;
  readonly port: FoundryPort;
  readonly services: LoadServices;
  /** The chat cards a removed charm's copy is kept on. */
  readonly messages: () => readonly ChatMessageDocument[];
  readonly onError: (error: unknown) => void;
  /** Runs later; a timer by default. */
  readonly later?: (fn: () => void, ms: number) => void;
}

const SPENT_DELAY_MS = 3000;

const isRestItem = (item: ItemDocument): boolean =>
  item.getFlag(MODULE_ID, FLAG.restItem) !== undefined;

/** Whether any character holds a charm or die the module gave. */
const anyRestItem = (port: FoundryPort): boolean =>
  port.characters().some((actor) => actor.items.find(isRestItem) !== undefined);

const usesChanged = (changes: unknown): boolean =>
  (changes as { system?: { uses?: unknown } } | null)?.system?.uses !==
  undefined;

export function installRestItemWatch(deps: RestItemWatchDeps): void {
  const later =
    deps.later ??
    ((fn: () => void, ms: number) => {
      setTimeout(fn, ms);
    });
  const sweep = (): void => {
    if (!deps.port.isActiveGM() || !anyRestItem(deps.port)) return;
    deps
      .services()
      .then((s) => s.sweepRestItems(deps.port, deps.messages))
      .catch(deps.onError);
  };
  deps.hooks.on("updateItem", (item: ItemDocument, changes: unknown) => {
    if (!deps.port.isActiveGM() || !usesChanged(changes)) return;
    if (!isRestItem(item)) return;
    later(() => {
      deps
        .services()
        .then((s) => s.removeIfSpent(item, deps.messages))
        .catch(deps.onError);
    }, SPENT_DELAY_MS);
  });
  deps.hooks.on("updateWorldTime", sweep);
  sweep();
}
