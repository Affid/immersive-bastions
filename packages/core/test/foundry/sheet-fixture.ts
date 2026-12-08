import type { BastionSummary } from "../../src/domain/next-steps.ts";
import type {
  SheetModel,
  SheetTile,
} from "../../src/foundry/sheet-bastion-view.ts";

/** What the sheet's views are tested with. */

export const T = "immersive-bastions.sheet";

/** Keys and their data, without quotes, which the views escape. */
export const l = (
  key: string,
  data?: Readonly<Record<string, string>>,
): string =>
  data
    ? `${key}(${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")})`
    : key;

/** Slots with `basic` and `special` free of `max` each. */
export const slots = (basic: number, special: number, max = 2) => ({
  basic: { value: max - basic, max, free: basic },
  special: { value: max - special, max, free: special },
});

export function tile(over: Partial<SheetTile> = {}): SheetTile {
  return {
    id: "f1",
    name: "Smithy",
    img: "",
    special: true,
    status: "working",
    progress: { value: 3, max: 7 },
    outcome: "Craft: 4 day(s) left after this turn.",
    ...over,
  };
}

export const basicTile = tile({
  id: "b1",
  name: "Bedroom",
  special: false,
  status: "idle",
  progress: null,
  outcome: "Idle.",
});

export function model(over: Partial<SheetModel> = {}): SheetModel {
  return {
    name: "Seren",
    days: 7,
    editable: true,
    tiles: [],
    staff: { hirelings: 0, defenders: 0, defenderMax: 0 },
    slots: slots(2, 2),
    ...over,
  };
}

export function summary(over: Partial<BastionSummary> = {}): BastionSummary {
  return {
    facilities: [],
    steps: [{ kind: "busy" }],
    counts: {
      working: 2,
      idle: 1,
      awaiting: 1,
      locked: 0,
      disabled: 0,
      unbuilt: 0,
    },
    mode: "orders",
    choices: 0,
    turn: 3,
    purse: { pp: 0, gp: 140, ep: 0, sp: 0, cp: 0 },
    ...over,
  };
}
