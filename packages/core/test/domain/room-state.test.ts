import { describe, expect, it } from "vitest";
import { roomState, type RoomInput } from "../../src/domain/room-state.ts";

const idle: RoomInput = {
  built: true,
  disabled: false,
  awaitingPayment: false,
  lockedResults: false,
  progress: { value: 0, max: null, order: "" },
};

describe("roomState", () => {
  it("is idle without an order", () => {
    expect(roomState(idle)).toEqual({
      status: "idle",
      order: "",
      fraction: 0,
      daysLeft: 0,
    });
  });

  it("works on an order and tells how far along it is", () => {
    expect(
      roomState({ ...idle, progress: { value: 3, max: 7, order: "craft" } }),
    ).toEqual({
      status: "working",
      order: "craft",
      fraction: 3 / 7,
      daysLeft: 4,
    });
  });

  it("names what holds the room up, most serious first", () => {
    const running = { ...idle, progress: { value: 0, max: 7, order: "craft" } };

    expect(roomState({ ...running, built: false }).status).toBe("unbuilt");
    expect(
      roomState({ ...running, disabled: true, lockedResults: true }).status,
    ).toBe("disabled");
    expect(
      roomState({ ...running, lockedResults: true, awaitingPayment: true })
        .status,
    ).toBe("locked");
    expect(roomState({ ...running, awaitingPayment: true }).status).toBe(
      "awaiting",
    );
  });

  it("keeps progress within the order", () => {
    expect(
      roomState({ ...idle, progress: { value: 9, max: 7, order: "trade" } }),
    ).toMatchObject({
      fraction: 1,
      daysLeft: 0,
    });
  });
});
