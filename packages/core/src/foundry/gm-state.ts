import { MODULE_ID } from "../constants.ts";
import { createSerializer } from "./serial.ts";
import type { SettingsStore } from "./settings.ts";

/**
 * What only the GM may decide about a bastion, kept in a world setting
 * (players can't write world settings, unlike flags on actors they own):
 * the GM's own turn count, the turn whose event was rolled, and whether
 * the owner is out of commission.
 */
export interface GmBastionState {
  readonly turn: number;
  /** The turn whose Bastion Event was rolled; -1 for none. */
  readonly rolledFor: number;
  readonly outOfCommission: boolean;
  /** The bastion is completely enclosed by defensive walls. */
  readonly walled: boolean;
  /** Turns in a row without orders while out of commission (neglect). */
  readonly idleTurns: number;
  /** The hirelings left the bastion for neglect. */
  readonly abandoned: boolean;
}

export const NEW_GM_STATE: GmBastionState = Object.freeze({
  turn: 0,
  rolledFor: -1,
  outOfCommission: false,
  walled: false,
  idleTurns: 0,
  abandoned: false,
});

export interface GmStateStore {
  get(bastionId: string): GmBastionState;
  update(bastionId: string, patch: Partial<GmBastionState>): Promise<void>;
  /** Drops the entries of deleted bastion actors (docs/PLAN.md 13, 333). */
  prune(known: (bastionId: string) => boolean): Promise<void>;
}

export const GM_STATE_KEY = "bastionState";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function readOne(value: unknown): GmBastionState {
  if (!isRecord(value)) return NEW_GM_STATE;
  return {
    turn: Number.isSafeInteger(value.turn) ? (value.turn as number) : 0,
    rolledFor: Number.isSafeInteger(value.rolledFor)
      ? (value.rolledFor as number)
      : -1,
    outOfCommission: value.outOfCommission === true,
    walled: value.walled === true,
    idleTurns: Number.isSafeInteger(value.idleTurns)
      ? Math.max(0, value.idleTurns as number)
      : 0,
    abandoned: value.abandoned === true,
  };
}

export interface WritableSettings extends SettingsStore {
  set(namespace: string, key: string, value: unknown): Promise<unknown>;
}

/** The store over Foundry's settings; `update` works on a GM's client only. */
export function settingsGmState(store: WritableSettings): GmStateStore {
  const all = (): Record<string, unknown> => {
    const stored = store.get(MODULE_ID, GM_STATE_KEY);
    return isRecord(stored) ? stored : {};
  };
  // One setting holds every bastion: writes go one at a time, each on
  // the latest value, so two bastions never overwrite each other.
  const queue = createSerializer();
  return {
    get: (id) => readOne(all()[id]),
    update: (id, patch) =>
      queue(GM_STATE_KEY, async () => {
        const current = all();
        await store.set(MODULE_ID, GM_STATE_KEY, {
          ...current,
          [id]: { ...readOne(current[id]), ...patch },
        });
      }),
    prune: (known) =>
      queue(GM_STATE_KEY, async () => {
        const current = Object.entries(all());
        const kept = current.filter(([id]) => known(id));
        if (kept.length < current.length)
          await store.set(MODULE_ID, GM_STATE_KEY, Object.fromEntries(kept));
      }),
  };
}

/** An in-memory store, for tests and for worlds without the setting. */
export function memoryGmState(): GmStateStore {
  const states = new Map<string, GmBastionState>();
  return {
    get: (id) => states.get(id) ?? NEW_GM_STATE,
    update: (id, patch) => {
      states.set(id, { ...(states.get(id) ?? NEW_GM_STATE), ...patch });
      return Promise.resolve();
    },
    prune: (known) => {
      for (const id of [...states.keys()]) if (!known(id)) states.delete(id);
      return Promise.resolve();
    },
  };
}
