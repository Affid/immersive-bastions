import { describe, expect, it } from "vitest";
import {
  MAX_FIELDS,
  MAX_UNDO_CHARS,
  docKind,
  isJson,
  pathAllowed,
  readUndo,
  undoFits,
  type UndoRecord,
} from "../../src/domain/turn-undo.ts";

const ID = "abcdefghijklmnop";
const ID2 = "qrstuvwxyz012345";

const record = (overrides: Partial<UndoRecord> = {}): UndoRecord => ({
  turn: 4,
  fields: [
    {
      doc: `facility:${ID}`,
      path: "system.progress.value",
      before: 3,
      after: 0,
    },
    {
      doc: "bastion",
      path: "flags.immersive-bastions.ledger.e1",
      after: { id: "e1", status: "paid" },
    },
    { doc: "gm", path: "turn", before: 3, after: 4 },
  ],
  coins: [
    {
      doc: "bastion",
      before: { pp: 0, gp: 10, ep: 0, sp: 0, cp: 0 },
      after: { pp: 0, gp: 40, ep: 0, sp: 0, cp: 0 },
    },
  ],
  made: [
    {
      doc: `item:bastion:${ID2}`,
      look: { name: "Longsword", quantity: 2, container: ID },
    },
  ],
  deleted: [{ doc: `effect:${ID2}`, data: { _id: ID2, name: "Fortified" } }],
  cards: [ID],
  ...overrides,
});

describe("docKind", () => {
  it("names each kind of document a record may touch", () => {
    // Arrange
    const keys = [
      "bastion",
      "character",
      "gm",
      `facility:${ID}`,
      `staff:${ID}`,
      `item:bastion:${ID}`,
      `item:character:${ID}`,
      `effect:${ID}`,
      `page:${ID}.${ID2}`,
    ];

    // Act
    const kinds = keys.map(docKind);

    // Assert
    expect(kinds).toEqual([
      "bastion",
      "character",
      "gm",
      "facility",
      "staff",
      "item",
      "item",
      "effect",
      "page",
    ]);
  });

  it("refuses unknown kinds and malformed ids", () => {
    // Arrange
    const keys = ["scene", "facility:a-b", `item:scene:${ID}`, `page:${ID}`];

    // Act
    const kinds = keys.map(docKind);

    // Assert
    expect(kinds).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe("pathAllowed", () => {
  it("allows a facility's own fields and the module's flags", () => {
    // Arrange
    const paths = [
      "system.progress.value",
      "system.trade.stock.stocked",
      "system.size",
      "system.disabled",
      "system.defenders.value",
      "flags.immersive-bastions.recruit",
    ];

    // Act
    const allowed = paths.map((p) => pathAllowed("facility", p));

    // Assert
    expect(allowed.every(Boolean)).toBe(true);
  });

  it("refuses ownership, other flags, the turn log and odd paths", () => {
    // Arrange
    const cases: [Parameters<typeof pathAllowed>[0], string][] = [
      ["facility", "ownership.default"],
      ["facility", "system.description.value"],
      ["bastion", "flags.dnd5e.x"],
      ["bastion", "flags.immersive-bastions.turnLog"],
      ["bastion", "flags.immersive-bastions.turnLog.4"],
      ["bastion", "flags.immersive-bastions.a..b"],
      ["bastion", "flags.immersive-bastions.-=x"],
      ["staff", "system.attributes.hp.value"],
      ["item", "system.container"],
      ["gm", "secret"],
      ["character", "system.currency.gp"],
      ["facility", "flags.immersive-bastions.__proto__.x"],
      ["staff", "flags.immersive-bastions.constructor"],
      ["bastion", "flags.immersive-bastions.ownerUuid"],
      ["bastion", "flags.immersive-bastions.schemaVersion"],
    ];

    // Act
    const allowed = cases.map(([kind, path]) => pathAllowed(kind, path));

    // Assert
    expect(allowed.some(Boolean)).toBe(false);
  });

  it("allows the GM's state keys and an item's quantity", () => {
    // Arrange / Act
    const allowed = [
      pathAllowed("gm", "turn"),
      pathAllowed("gm", "idleTurns"),
      pathAllowed("item", "system.quantity"),
      pathAllowed("staff", "flags.immersive-bastions.status"),
    ];

    // Assert
    expect(allowed).toEqual([true, true, true, true]);
  });
});

describe("isJson", () => {
  it("accepts plain data and refuses what JSON can't hold", () => {
    // Arrange
    const deep = {
      a: { b: { c: { d: { e: { f: { g: { h: { i: 1 } } } } } } } },
    };

    // Act / Assert
    expect(isJson({ a: [1, "x", null, true] })).toBe(true);
    expect(isJson(Number.NaN)).toBe(false);
    expect(isJson(undefined)).toBe(false);
    expect(isJson(() => 1)).toBe(false);
    expect(isJson(deep)).toBe(false);
  });
});

describe("readUndo", () => {
  it("reads a well-formed record", () => {
    // Arrange
    const raw = record();

    // Act
    const read = readUndo(raw);

    // Assert
    expect(read).toEqual(raw);
  });

  it("refuses a record with a field it may not write", () => {
    // Arrange
    const raw = record({
      fields: [{ doc: "bastion", path: "ownership.x", before: 1, after: 2 }],
    });

    // Act / Assert
    expect(readUndo(raw)).toBeUndefined();
  });

  it("refuses a change that keeps no value on either side", () => {
    // Arrange
    const raw = record({ fields: [{ doc: "gm", path: "turn" }] });

    // Act / Assert
    expect(readUndo(raw)).toBeUndefined();
  });

  it("refuses made and deleted documents of the wrong kind", () => {
    // Arrange / Act / Assert
    expect(
      readUndo(record({ made: [{ doc: "bastion", look: {} }] })),
    ).toBeUndefined();
    expect(
      readUndo(record({ deleted: [{ doc: `staff:${ID}`, data: {} }] })),
    ).toBeUndefined();
  });

  it("refuses coins that aren't whole and not negative", () => {
    // Arrange
    const raw = record({
      coins: [
        {
          doc: "bastion",
          before: { pp: 0, gp: -1, ep: 0, sp: 0, cp: 0 },
          after: { pp: 0, gp: 1, ep: 0, sp: 0, cp: 0 },
        },
      ],
    });

    // Act / Assert
    expect(readUndo(raw)).toBeUndefined();
  });

  it("refuses a record over its limits", () => {
    // Arrange
    const many = Array.from({ length: MAX_FIELDS + 1 }, (_, i) => ({
      doc: "gm",
      path: "turn",
      before: i,
      after: i + 1,
    }));

    // Act / Assert
    expect(readUndo(record({ fields: many }))).toBeUndefined();
    expect(readUndo("x")).toBeUndefined();
    expect(readUndo(record({ turn: -1 }))).toBeUndefined();
  });
});

describe("undoFits", () => {
  it("measures the record as stored", () => {
    // Arrange
    const small = record();
    const big = record({
      deleted: [
        { doc: `effect:${ID2}`, data: { text: "x".repeat(MAX_UNDO_CHARS) } },
      ],
    });

    // Act / Assert
    expect(undoFits(small)).toBe(true);
    expect(undoFits(big)).toBe(false);
  });
});
