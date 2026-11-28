import { MODULE_ID } from "../constants.ts";
import type { HookBus } from "./completions.ts";
import { FLAG } from "./flags.ts";

/**
 * When rooms take their presets (docs/PLAN-ROOM-PRESETS.md 4.4): on the
 * active GM's client, while the setting is on, after anything that can
 * change a room's state. A burst of changes runs once, 250 ms after the
 * first; runs start at most once a second, whatever a player changes; a
 * change during a run brings one more run after it.
 */

export interface WatchDeps {
  /** Applies every room's preset (`applyPresets`). */
  readonly run: () => Promise<unknown>;
  readonly isActiveGM: () => boolean;
  /** The "Apply room presets automatically" setting. */
  readonly enabled: () => boolean;
  readonly onError: (error: unknown) => void;
}

export interface PresetWatch {
  /** Applies once, as at startup. */
  start(): void;
}

const SETTLE_MS = 250;
const GAP_MS = 1000;

/** Facility fields a room's state reads. */
const ROOM_FIELDS = ["progress", "disabled", "building", "hirelings"];

/** Bastion actor flags a room's state reads: payment, holds, locked results. */
const BASTION_FLAGS: readonly string[] = [
  FLAG.ledger,
  FLAG.orderHolds,
  FLAG.lockedResults,
];

type Changes = Readonly<Record<string, unknown>> & {
  readonly system?: Readonly<Record<string, unknown>>;
  readonly flags?: Readonly<Record<string, unknown>>;
};

interface Typed {
  readonly type?: string;
}

const isFacility = (item: Typed): boolean => item.type === "facility";

function facilityChanged(item: Typed, changes: Changes): boolean {
  return (
    isFacility(item) &&
    ROOM_FIELDS.some((field) => changes.system?.[field] !== undefined)
  );
}

function bastionChanged(changes: Changes): boolean {
  const ours = changes.flags?.[MODULE_ID];
  if (typeof ours !== "object" || ours === null) return false;
  return Object.keys(ours).some((key) => BASTION_FLAGS.includes(key));
}

/** A region change other than the state it showed, which runs write. */
function regionChanged(changes: Changes): boolean {
  const ours = changes.flags?.[MODULE_ID];
  if (typeof ours !== "object" || ours === null) return false;
  return Object.keys(ours).some((key) => key !== FLAG.presetApplied);
}

function scheduler(deps: WatchDeps): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let again = false;
  let lastRun = Number.NEGATIVE_INFINITY;
  const schedule = (): void => {
    if (!deps.isActiveGM()) return;
    if (running) {
      again = true;
      return;
    }
    if (timer !== undefined) return;
    const wait = Math.max(SETTLE_MS, lastRun + GAP_MS - Date.now());
    timer = setTimeout(() => void go(), Math.min(wait, GAP_MS));
  };
  const go = async (): Promise<void> => {
    timer = undefined;
    if (!deps.isActiveGM() || !deps.enabled()) return;
    running = true;
    lastRun = Date.now();
    try {
      await deps.run();
    } catch (error: unknown) {
      deps.onError(error);
    } finally {
      running = false;
      if (again) {
        again = false;
        schedule();
      }
    }
  };
  return schedule;
}

export function installPresetWatch(
  hooks: HookBus,
  deps: WatchDeps,
): PresetWatch {
  const schedule = scheduler(deps);
  const always = (): void => {
    schedule();
  };
  hooks.on("updateItem", (item: Typed, changes: Changes) => {
    if (facilityChanged(item, changes)) schedule();
  });
  for (const hook of ["createItem", "deleteItem"])
    hooks.on(hook, (item: Typed) => {
      if (isFacility(item)) schedule();
    });
  hooks.on("updateActor", (_actor: unknown, changes: Changes) => {
    if (bastionChanged(changes)) schedule();
  });
  hooks.on("updateRegion", (_region: unknown, changes: Changes) => {
    if (regionChanged(changes)) schedule();
  });
  // A user connecting may make this client the active GM.
  for (const hook of ["createRegion", "createScene", "userConnected"])
    hooks.on(hook, always);
  hooks.on("updateSetting", (setting: { key?: string }) => {
    if (setting.key === `${MODULE_ID}.applyPresets`) schedule();
  });
  return { start: schedule };
}
