import { describe, expect, it } from "vitest";
import {
  auditRoom,
  readHold,
  type AuditInput,
} from "../../src/domain/order-hold.ts";
import { recordFor } from "../../src/domain/order-record.ts";
import type { RoomOrder } from "../../src/domain/room-order.ts";

const ROOM: RoomOrder = {
  order: "craft",
  days: 10,
  craftItem: "Item.sword",
  quantity: 1,
  buildingSize: null,
  size: "roomy",
  special: true,
  trade: null,
};

const RECORD = recordFor(ROOM, {
  entryId: "e1",
  costGp: 200,
  recruit: null,
  issuedAt: 0,
  by: "u1",
});

function input(changes: Partial<AuditInput> = {}): AuditInput {
  return {
    room: ROOM,
    record: undefined,
    held: false,
    costGp: 200,
    capsRefused: false,
    unlisted: false,
    ...changes,
  };
}

describe("auditRoom", () => {
  it("lets go of anything kept for an idle room", () => {
    expect(auditRoom(input({ room: { ...ROOM, order: "" } }))).toEqual({
      kind: "idle",
    });
  });

  it("keeps a held room held", () => {
    expect(auditRoom(input({ held: true, record: RECORD }))).toEqual({
      kind: "held",
    });
  });

  it("passes a room that runs what was recorded", () => {
    expect(auditRoom(input({ record: RECORD }))).toEqual({ kind: "ok" });
  });

  it("holds a costly order nobody recorded", () => {
    expect(auditRoom(input())).toEqual({ kind: "hold", reason: "unrecorded" });
  });

  it("holds an order changed since it was recorded", () => {
    const swapped = { ...ROOM, craftItem: "Item.vorpal" };
    expect(auditRoom(input({ room: swapped, record: RECORD }))).toEqual({
      kind: "hold",
      reason: "changed",
    });
  });

  it("holds a craft the limits refuse, recorded or not", () => {
    expect(auditRoom(input({ capsRefused: true }))).toEqual({
      kind: "hold",
      reason: "caps",
    });
  });

  it("holds a craft no tool list knows until a GM accepts it", () => {
    expect(auditRoom(input({ unlisted: true }))).toEqual({
      kind: "hold",
      reason: "unlisted",
    });
    expect(auditRoom(input({ unlisted: true, record: RECORD }))).toEqual({
      kind: "ok",
    });
  });

  it("reads an unlisted hold back, with its item", () => {
    const hold = { reason: "unlisted", costGp: 5, at: 10 };
    expect(readHold(hold)).toEqual(hold);
    const withItem = { ...hold, craftItem: "Compendium.w.p.Item.x" };
    expect(readHold(withItem)).toEqual(withItem);
    expect(readHold({ ...hold, craftItem: "bad item!" })).toBeUndefined();
  });

  it("holds an order the rules can't price", () => {
    expect(auditRoom(input({ costGp: null }))).toEqual({
      kind: "hold",
      reason: "unrecorded",
    });
  });

  it("records a free order quietly, even in place of another", () => {
    const research = { ...ROOM, order: "research" };
    expect(auditRoom(input({ room: research, costGp: 0 }))).toEqual({
      kind: "record",
    });
    expect(
      auditRoom(input({ room: research, costGp: 0, record: RECORD })),
    ).toEqual({ kind: "record" });
  });
});

describe("readHold", () => {
  it("reads a hold back", () => {
    const hold = { reason: "changed", costGp: 5, at: 10 };
    expect(readHold(hold)).toEqual(hold);
  });

  it.each([
    null,
    { reason: "bored", costGp: 5, at: 1 },
    { reason: "caps", costGp: -1, at: 1 },
    { reason: "caps", costGp: 1, at: Number.NaN },
  ])("refuses %j", (raw) => {
    expect(readHold(raw)).toBeUndefined();
  });
});
