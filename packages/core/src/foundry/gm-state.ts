import { MODULE_ID } from "../constants.ts";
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
}

export const NEW_GM_STATE: GmBastionState = Object.freeze({
  turn: 0,
  rolledFor: -1,
  outOfCommission: false,
  walled: false,
});

export interface GmStateStore {
  get(bastionId: string): GmBastionState;
  update(bastionId: string, patch: Partial<GmBastionState>): Promise<void>;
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
  return {
    get: (id) => readOne(all()[id]),
    update: async (id, patch) => {
      const current = all();
      await store.set(MODULE_ID, GM_STATE_KEY, {
        ...current,
        [id]: { ...readOne(current[id]), ...patch },
      });
    },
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
  };
}
