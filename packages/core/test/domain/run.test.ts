import { describe, expect, it } from "vitest";
import {
  availabilityOf,
  choicesFor,
  givesOrders,
  MAX_WEEKS,
  missedWeeks,
  presenceFor,
  previewOwner,
  readWeeks,
  weeksFor,
  type Availability,
  type RoomPreviewInput,
} from "../../src/domain/run.ts";
import type { QueuedOrder } from "../../src/domain/week-plan.ts";

const order = (id: string, days = 7, gold = 10): QueuedOrder => ({
  id,
  activityId: "craftOrder000000",
  order: "craft",
  config: { costs: { days, gold } },
  label: `Craft ${id}`,
});

const room = (patch: Partial<RoomPreviewInput> = {}): RoomPreviewInput => ({
  name: "Smithy",
  busyWeeks: 0,
  room: { queue: [], repeat: null },
  ...patch,
});

describe("availability", () => {
  const cases: [Availability, ReturnType<typeof presenceFor>][] = [
    ["present", { away: false, canCommunicate: false, outOfCommission: false }],
    ["in-touch", { away: true, canCommunicate: true, outOfCommission: false }],
    ["away", { away: true, canCommunicate: false, outOfCommission: false }],
    ["out", { away: false, canCommunicate: false, outOfCommission: true }],
  ];

  it.each(cases)("%s is a presence, and back", (availability, presence) => {
    expect(presenceFor(availability)).toEqual(presence);
    expect(availabilityOf(presence)).toBe(availability);
  });

  it("counts out of commission before being away", () => {
    expect(
      availabilityOf({
        away: true,
        canCommunicate: true,
        outOfCommission: true,
      }),
    ).toBe("out");
  });

  it("lets owners at the bastion or in touch give orders", () => {
    expect(
      ["present", "in-touch", "away", "out"].map((a) =>
        givesOrders(a as Availability),
      ),
    ).toEqual([true, true, false, false]);
  });
});

describe("readWeeks", () => {
  it.each([
    [1, 1],
    ["12", 12],
    [MAX_WEEKS, MAX_WEEKS],
  ])("reads %o as %o weeks", (value, weeks) => {
    expect(readWeeks(value)).toBe(weeks);
  });

  it.each([0, -1, 61, 2.5, "abc", "", null, undefined])(
    "refuses %o",
    (value) => {
      expect(readWeeks(value)).toBeUndefined();
    },
  );
});

describe("choicesFor", () => {
  it("offers to issue an unaffordable order waiting for payment", () => {
    expect(choicesFor("unaffordable")).toEqual([
      "retry",
      "await",
      "skip",
      "remove",
      "stop",
    ]);
  });

  it("offers the same for a cost the GM decides", () => {
    expect(choicesFor("approval")).toEqual(choicesFor("unaffordable"));
  });

  it("offers no waiting for a refused order", () => {
    expect(choicesFor("refused")).toEqual(["retry", "skip", "remove", "stop"]);
  });
});

describe("weeksFor", () => {
  it.each([
    [7, 1],
    [8, 2],
    [14, 2],
    [0, 1],
  ])("an order of %i days takes %i week(s)", (days, weeks) => {
    expect(weeksFor(days, 7)).toBe(weeks);
  });
});

describe("previewOwner", () => {
  const owner = (
    rooms: RoomPreviewInput[],
    moneyGp = 100,
    availability: Availability = "present",
  ) => ({
    availability,
    rooms,
    moneyGp,
  });

  it("schedules a room's queue one order after another", () => {
    // Arrange: a 2-week order, then a 1-week one
    const rooms = [
      room({ room: { queue: [order("a", 14), order("b", 7)], repeat: null } }),
    ];

    // Act
    const preview = previewOwner(owner(rooms), 5, 7);

    // Assert
    expect(preview.orders.map((o) => [o.label, o.week])).toEqual([
      ["Craft a", 1],
      ["Craft b", 3],
    ]);
  });

  it("starts after the room's current order, and repeats every free week", () => {
    // Arrange
    const rooms = [
      room({
        busyWeeks: 2,
        room: { queue: [order("a")], repeat: order("r", 7, 5) },
      }),
    ];

    // Act
    const preview = previewOwner(owner(rooms), 5, 7);

    // Assert
    expect(preview.orders.map((o) => [o.label, o.week])).toEqual([
      ["Craft a", 3],
      ["Craft r", 4],
      ["Craft r", 5],
    ]);
    expect(preview.totalGp).toBe(20);
  });

  it("schedules nothing in a room held for payment, and says so", () => {
    const rooms = [
      room({ busyWeeks: null, room: { queue: [order("a")], repeat: null } }),
    ];

    const preview = previewOwner(owner(rooms), 5, 7);

    expect(preview.orders).toEqual([]);
    expect(preview.held).toEqual(["Smithy"]);
  });

  it("shows a shortfall before the run", () => {
    // Arrange
    const rooms = [
      room({
        room: { queue: [order("a", 7, 60), order("b", 7, 60)], repeat: null },
      }),
    ];

    // Act
    const preview = previewOwner(owner(rooms, 100), 5, 7);

    // Assert
    expect(preview).toMatchObject({ totalGp: 120, moneyGp: 100, shortGp: 20 });
  });

  it("issues nothing for an owner who can't give orders", () => {
    const rooms = [room({ room: { queue: [order("a")], repeat: order("r") } })];

    const preview = previewOwner(owner(rooms, 100, "away"), 5, 7);

    expect(preview).toMatchObject({
      givesOrders: false,
      orders: [],
      totalGp: 0,
      shortGp: 0,
    });
  });

  it("names the room of each order and orders them by week", () => {
    // Arrange
    const rooms = [
      room({ name: "Smithy", room: { queue: [order("a", 14)], repeat: null } }),
      room({
        name: "Library",
        busyWeeks: 1,
        room: { queue: [order("b")], repeat: null },
      }),
    ];

    // Act
    const preview = previewOwner(owner(rooms), 3, 7);

    // Assert
    expect(preview.orders.map((o) => [o.room, o.week])).toEqual([
      ["Smithy", 1],
      ["Library", 2],
    ]);
  });
});

describe("missedWeeks", () => {
  const DAY = 86_400;

  it.each([
    [21 * DAY, 3],
    [20 * DAY, 2],
    [7 * DAY, 1],
    [6 * DAY, 0],
    [-30 * DAY, 0],
    [1000 * DAY, 60],
  ])("a clock change of %i seconds misses %i week(s)", (delta, weeks) => {
    expect(missedWeeks(delta, 7)).toBe(weeks);
  });

  it("counts in turns of dnd5e's length", () => {
    expect(missedWeeks(30 * DAY, 10)).toBe(3);
  });
});
