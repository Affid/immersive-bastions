/**
 * Which look a room on the map takes: its preset state, and the states it
 * falls back to when the GM captured none for it (docs/PLAN-ROOM-PRESETS.md
 * 4.1). Finer than the map label's status: a working room names its order.
 */

/** Orders a working room names; any other running order is plain working. */
export const WORKING_ORDERS = [
  "craft",
  "harvest",
  "trade",
  "recruit",
  "research",
  "empower",
  "change",
  "enlarge",
] as const;

export type WorkingOrder = (typeof WORKING_ORDERS)[number];

export type PresetState =
  | "building"
  | "unbuilt"
  | "disabled"
  | "locked"
  | "awaiting"
  | "working"
  | `working:${WorkingOrder}`
  | "unstaffed"
  | "idle";

/** Every state, in the order the presets window lists them. */
export const PRESET_STATES: readonly PresetState[] = [
  "idle",
  "working",
  ...WORKING_ORDERS.map((o): PresetState => `working:${o}`),
  "awaiting",
  "locked",
  "disabled",
  "unstaffed",
  "building",
  "unbuilt",
];

const KNOWN: ReadonlySet<string> = new Set(PRESET_STATES);

export function isPresetState(value: unknown): value is PresetState {
  return typeof value === "string" && KNOWN.has(value);
}

export interface PresetStateInput {
  readonly built: boolean;
  readonly disabled: boolean;
  readonly lockedResults: boolean;
  /** Its order waits for payment, or is held for a GM. */
  readonly awaitingPayment: boolean;
  /** The running order, empty when none. */
  readonly order: string;
  readonly hirelingSlots: number;
  readonly hirelings: number;
}

function workingState(order: string): PresetState {
  const named = `working:${order}`;
  return isPresetState(named) ? named : "working";
}

/** The room's state, what holds it up first. */
export function presetState(input: PresetStateInput): PresetState {
  if (!input.built) return input.order === "build" ? "building" : "unbuilt";
  if (input.disabled) return "disabled";
  if (input.lockedResults) return "locked";
  if (input.awaitingPayment) return "awaiting";
  if (input.order !== "") return workingState(input.order);
  if (input.hirelingSlots > 0 && input.hirelings === 0) return "unstaffed";
  return "idle";
}

/** The state, then what it falls back to, ending with idle. */
export function presetFallbacks(state: PresetState): readonly PresetState[] {
  if (state === "idle") return ["idle"];
  if (state.startsWith("working:")) return [state, "working", "idle"];
  if (state === "building") return ["building", "unbuilt", "idle"];
  return [state, "idle"];
}

/** The first state along the fallbacks that has a preset, if any. */
export function chooseState(
  state: PresetState,
  available: ReadonlySet<string>,
): PresetState | undefined {
  return presetFallbacks(state).find((s) => available.has(s));
}
