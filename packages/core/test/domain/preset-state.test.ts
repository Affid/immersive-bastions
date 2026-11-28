import { describe, expect, it } from "vitest";
import {
  chooseState,
  isPresetState,
  PRESET_STATES,
  presetFallbacks,
  presetState,
  type PresetStateInput,
} from "../../src/domain/preset-state.ts";

const idle: PresetStateInput = {
  built: true,
  disabled: false,
  lockedResults: false,
  awaitingPayment: false,
  order: "",
  hirelingSlots: 0,
  hirelings: 0,
};

describe("presetState", () => {
  it("is idle with nothing running", () => {
    expect(presetState(idle)).toBe("idle");
  });

  it("names the running order", () => {
    expect(presetState({ ...idle, order: "craft" })).toBe("working:craft");
    expect(presetState({ ...idle, order: "change" })).toBe("working:change");
  });

  it("reads an order it doesn't know as plain working", () => {
    expect(presetState({ ...idle, order: "repair" })).toBe("working");
  });

  it("tells a room being built from one never started", () => {
    expect(presetState({ ...idle, built: false, order: "build" })).toBe(
      "building",
    );
    expect(presetState({ ...idle, built: false })).toBe("unbuilt");
  });

  it("puts what holds the room up first, most serious first", () => {
    // Arrange
    const running = { ...idle, order: "craft" };

    // Act and assert
    expect(presetState({ ...running, built: false, disabled: true })).toBe(
      "unbuilt",
    );
    expect(
      presetState({ ...running, disabled: true, lockedResults: true }),
    ).toBe("disabled");
    expect(
      presetState({ ...running, lockedResults: true, awaitingPayment: true }),
    ).toBe("locked");
    expect(presetState({ ...running, awaitingPayment: true })).toBe("awaiting");
  });

  it("is unstaffed only when idle with empty hireling slots", () => {
    const empty = { ...idle, hirelingSlots: 2, hirelings: 0 };

    expect(presetState(empty)).toBe("unstaffed");
    expect(presetState({ ...empty, hirelings: 1 })).toBe("idle");
    expect(presetState({ ...empty, order: "craft" })).toBe("working:craft");
  });
});

describe("presetFallbacks", () => {
  it("falls from a working order to working, then idle", () => {
    expect(presetFallbacks("working:trade")).toEqual([
      "working:trade",
      "working",
      "idle",
    ]);
  });

  it("falls from building to unbuilt, then idle", () => {
    expect(presetFallbacks("building")).toEqual([
      "building",
      "unbuilt",
      "idle",
    ]);
  });

  it("falls from anything else straight to idle", () => {
    expect(presetFallbacks("locked")).toEqual(["locked", "idle"]);
    expect(presetFallbacks("idle")).toEqual(["idle"]);
  });
});

describe("chooseState", () => {
  it("takes the first state along the fallbacks that has a preset", () => {
    expect(chooseState("working:craft", new Set(["idle", "working"]))).toBe(
      "working",
    );
    expect(chooseState("awaiting", new Set(["idle"]))).toBe("idle");
  });

  it("chooses nothing when no state along the way has a preset", () => {
    expect(chooseState("locked", new Set(["working"]))).toBeUndefined();
  });
});

describe("isPresetState", () => {
  it("knows every state and nothing else", () => {
    expect(PRESET_STATES).toHaveLength(16);
    for (const state of PRESET_STATES) expect(isPresetState(state)).toBe(true);
    expect(isPresetState("working:maintain")).toBe(false);
    expect(isPresetState(3)).toBe(false);
  });
});
