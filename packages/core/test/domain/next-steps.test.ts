import { describe, expect, it } from "vitest";
import {
  facilityCounts,
  freeSlots,
  nextSteps,
  type StepFacility,
  type StepsInput,
} from "../../src/domain/next-steps.ts";

function facility(over: Partial<StepFacility> = {}): StepFacility {
  return {
    id: "f1",
    name: "Smithy",
    special: true,
    status: "working",
    order: "craft",
    daysLeft: 4,
    orders: 1,
    ...over,
  };
}

function input(over: Partial<StepsInput> = {}): StepsInput {
  return {
    facilities: [facility()],
    mode: "orders",
    choices: 0,
    ...over,
  };
}

describe("nextSteps", () => {
  it("puts payments first, then finished work, events, idle facilities", () => {
    // Arrange
    const steps = nextSteps(
      input({
        mode: "undecided",
        choices: 2,
        facilities: [
          facility({ id: "idle", name: "Garden", status: "idle", order: "" }),
          facility({
            id: "locked",
            name: "Workshop",
            status: "locked",
            owed: { entryId: "e2", gp: 10, order: "craft" },
          }),
          facility({
            id: "pay",
            name: "Laboratory",
            status: "awaiting",
            owed: { entryId: "e1", gp: 25, order: "craft" },
          }),
        ],
      }),
    );

    // Assert
    expect(steps.map((s) => s.kind)).toEqual([
      "pay",
      "locked",
      "answer",
      "idle",
      "choose",
    ]);
    expect(steps[0]).toEqual({
      kind: "pay",
      facilityId: "pay",
      name: "Laboratory",
      order: "craft",
      gp: 25,
      entryId: "e1",
    });
    expect(steps[2]).toEqual({ kind: "answer", count: 2 });
    expect(steps[3]).toEqual({
      kind: "idle",
      facilityId: "idle",
      name: "Garden",
    });
  });

  it("tells a room held for the GM apart from one waiting for payment", () => {
    const steps = nextSteps(
      input({ facilities: [facility({ status: "awaiting", held: true })] }),
    );

    expect(steps).toEqual([{ kind: "held", facilityId: "f1", name: "Smithy" }]);
  });

  it("asks for an order or Maintain while no order was given this turn", () => {
    const steps = nextSteps(input({ mode: "undecided" }));

    expect(steps).toEqual([{ kind: "choose" }]);
  });

  it("says all is working once orders are given and nothing waits", () => {
    expect(nextSteps(input())).toEqual([{ kind: "busy" }]);
  });

  it("offers no orders in a Maintain turn", () => {
    const steps = nextSteps(
      input({
        mode: "maintain",
        facilities: [facility({ status: "idle", order: "" })],
      }),
    );

    expect(steps).toEqual([{ kind: "maintained" }]);
  });

  it("offers no orders to an owner away and out of touch, nor out of commission", () => {
    const away = nextSteps(
      input({
        mode: "undecided",
        refusal: "away",
        facilities: [facility({ status: "idle", order: "" })],
      }),
    );
    const out = nextSteps(input({ refusal: "out-of-commission" }));

    expect(away).toEqual([{ kind: "absent", reason: "away" }]);
    expect(out).toEqual([{ kind: "absent", reason: "out-of-commission" }]);
  });

  it("still asks an absent owner to pay and answer", () => {
    const steps = nextSteps(
      input({
        refusal: "away",
        choices: 1,
        facilities: [
          facility({
            status: "awaiting",
            owed: { entryId: "e1", gp: 5, order: "craft" },
          }),
        ],
      }),
    );

    expect(steps.map((s) => s.kind)).toEqual(["pay", "answer", "absent"]);
  });

  it("passes over idle basic facilities and special ones without orders", () => {
    const steps = nextSteps(
      input({
        facilities: [
          facility({ id: "b", special: false, status: "idle", order: "" }),
          facility({ id: "n", status: "idle", order: "", orders: 0 }),
        ],
      }),
    );

    expect(steps).toEqual([{ kind: "busy" }]);
  });

  it("passes over rooms out of use or not yet built", () => {
    const steps = nextSteps(
      input({
        facilities: [
          facility({ status: "disabled" }),
          facility({ id: "u", status: "unbuilt" }),
        ],
      }),
    );

    expect(steps).toEqual([{ kind: "busy" }]);
  });

  it("asks to pay a room waiting with no entry it can name as held", () => {
    // A room waits but its entry isn't readable: nothing the owner can pay.
    const steps = nextSteps(
      input({ facilities: [facility({ status: "awaiting" })] }),
    );

    expect(steps).toEqual([{ kind: "held", facilityId: "f1", name: "Smithy" }]);
  });
});

describe("facilityCounts", () => {
  it("counts facilities by state, idle only for special ones", () => {
    const counts = facilityCounts([
      facility(),
      facility({ id: "2" }),
      facility({ id: "3", status: "idle", order: "" }),
      facility({ id: "4", special: false, status: "idle", order: "" }),
      facility({ id: "5", status: "awaiting" }),
      facility({ id: "6", status: "locked" }),
      facility({ id: "7", status: "disabled" }),
      facility({ id: "8", status: "unbuilt" }),
    ]);

    expect(counts).toEqual({
      working: 2,
      idle: 1,
      awaiting: 1,
      locked: 1,
      disabled: 1,
      unbuilt: 1,
    });
  });
});

describe("freeSlots", () => {
  const advancement = {
    basic: { 5: 2 },
    special: { 5: 2, 9: 4, 13: 5, 17: 6 },
  };

  it("gives a level 5 character two of each with none chosen", () => {
    expect(freeSlots(advancement, 5, { basic: 0, special: 0 })).toEqual({
      basic: { value: 0, max: 2, free: 2 },
      special: { value: 0, max: 2, free: 2 },
    });
  });

  it("follows the levels and the facilities already chosen", () => {
    expect(freeSlots(advancement, 12, { basic: 3, special: 1 })).toEqual({
      basic: { value: 3, max: 2, free: 0 },
      special: { value: 1, max: 4, free: 3 },
    });
  });

  it("has none below the first level and reads a broken table as none", () => {
    expect(freeSlots(advancement, 4, { basic: 0, special: 0 })).toEqual({
      basic: { value: 0, max: 0, free: 0 },
      special: { value: 0, max: 0, free: 0 },
    });
    expect(
      freeSlots({ basic: { 5: "x" }, special: null }, 9, {
        basic: 0,
        special: 0,
      }),
    ).toEqual({
      basic: { value: 0, max: 0, free: 0 },
      special: { value: 0, max: 0, free: 0 },
    });
  });
});
