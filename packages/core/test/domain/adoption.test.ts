import { describe, expect, it } from "vitest";
import {
  guessGardenType,
  MAX_OLD_CARDS,
  oldUnpaidCards,
  orderDefault,
  paidAmount,
  readAdoption,
  roleFor,
  runningCard,
  sharedDefender,
  staffRows,
  type OrderCard,
  type PlacedActor,
  type PlacedSlot,
} from "../../src/domain/adoption.ts";

const card = (changes: Partial<OrderCard> = {}): OrderCard => ({
  id: "c1",
  facilityId: "smithy",
  order: "craft",
  gold: 8,
  paid: false,
  timestamp: 100,
  linked: false,
  ...changes,
});

describe("runningCard", () => {
  it("picks the room's latest card for the order it runs", () => {
    const cards = [
      card({ id: "old", timestamp: 1 }),
      card({ id: "new", timestamp: 5 }),
      card({ id: "other-room", facilityId: "lab", timestamp: 9 }),
      card({ id: "other-order", order: "trade", timestamp: 9 }),
    ];
    expect(runningCard(cards, "smithy", "craft")?.id).toBe("new");
  });

  it("skips a card the ledger already tracks", () => {
    const cards = [card({ id: "tracked", linked: true, timestamp: 9 })];
    expect(runningCard(cards, "smithy", "craft")).toBeUndefined();
  });
});

describe("orderDefault", () => {
  it("is Paid already when dnd5e's card says paid", () => {
    expect(orderDefault(false, card({ paid: true }))).toBe("paid");
  });

  it("is Paid already when the room says paid and there is no card", () => {
    expect(orderDefault(true, undefined)).toBe("paid");
  });

  it("is Owner pays for a card paid with no gold, which dnd5e never makes", () => {
    expect(orderDefault(true, card({ paid: true, gold: 0 }))).toBe("owner");
  });

  it("is Owner pays otherwise", () => {
    expect(orderDefault(false, card())).toBe("owner");
    expect(orderDefault(false, undefined)).toBe("owner");
  });
});

describe("paidAmount", () => {
  it("is what dnd5e's card says was paid", () => {
    expect(paidAmount(card({ gold: 8, paid: true }), 7)).toBe(8);
  });

  it("is the rules' price for a paid card of no gold", () => {
    expect(paidAmount(card({ gold: 0, paid: true }), 7)).toBe(7);
  });

  it("is the rules' price without a paid card", () => {
    expect(paidAmount(undefined, 7)).toBe(7);
    expect(paidAmount(card({ gold: 8, paid: false }), 7)).toBe(7);
  });
});

describe("oldUnpaidCards", () => {
  it("lists unpaid cards with gold, newest first, not the running ones", () => {
    const cards = [
      card({ id: "a", timestamp: 1 }),
      card({ id: "b", timestamp: 3 }),
      card({ id: "running", timestamp: 4 }),
      card({ id: "paid", paid: true }),
      card({ id: "free", gold: 0 }),
      card({ id: "tracked", linked: true }),
    ];
    const old = oldUnpaidCards(cards, new Set(["running"]));
    expect(old.map((c) => c.id)).toEqual(["b", "a"]);
  });

  it("keeps the newest few hundred", () => {
    const cards = Array.from({ length: MAX_OLD_CARDS + 5 }, (_, i) =>
      card({ id: `c${String(i)}`, timestamp: i }),
    );
    const old = oldUnpaidCards(cards, new Set());
    expect(old).toHaveLength(MAX_OLD_CARDS);
    expect(old[0]?.id).toBe(`c${String(MAX_OLD_CARDS + 4)}`);
  });
});

describe("roleFor", () => {
  it.each([
    ["smithy", "hirelings", "hireling"],
    ["warRoom", "hirelings", "lieutenant"],
    ["barrack", "defenders", "defender"],
    ["menagerie", "defenders", "creature"],
  ] as const)("%s %s: %s", (subtype, slot, role) => {
    expect(roleFor(subtype, slot)).toBe(role);
  });
});

const slot = (
  uuid: string,
  facilityId = "barrack",
  subtype = "barrack",
  kind: PlacedSlot["slot"] = "defenders",
): PlacedSlot => ({ facilityId, subtype, slot: kind, uuid });

const actor = (uuid: string, changes: Partial<PlacedActor> = {}) =>
  [
    uuid,
    { uuid, linkable: true, own: false, elsewhere: false, ...changes },
  ] as const;

describe("staffRows", () => {
  it("gives one row per hand-placed actor, with its role and rooms", () => {
    const slots = [
      slot("Actor.guard"),
      slot("Actor.guard"),
      slot("Actor.ann", "smithy", "smithy", "hirelings"),
      slot("Actor.ann", "garden", "garden", "hirelings"),
    ];
    const actors = new Map([actor("Actor.guard"), actor("Actor.ann")]);
    expect(staffRows(slots, actors)).toEqual([
      {
        uuid: "Actor.guard",
        role: "defender",
        rooms: ["barrack"],
        canLink: true,
      },
      {
        uuid: "Actor.ann",
        role: "hireling",
        rooms: ["smithy", "garden"],
        canLink: true,
      },
    ]);
  });

  it("leaves out the module's staff and actors that are gone", () => {
    const slots = [slot("Actor.own"), slot("Actor.gone")];
    const actors = new Map([actor("Actor.own", { own: true })]);
    expect(staffRows(slots, actors)).toEqual([]);
  });

  it("can't link an actor of another character or one it can't flag", () => {
    const slots = [slot("Actor.shared"), slot("Actor.pc")];
    const actors = new Map([
      actor("Actor.shared", { elsewhere: true }),
      actor("Actor.pc", { linkable: false }),
    ]);
    expect(staffRows(slots, actors).map((r) => r.canLink)).toEqual([
      false,
      false,
    ]);
  });
});

describe("sharedDefender", () => {
  const slots = [
    slot("Actor.guard"),
    slot("Actor.guard"),
    slot("Actor.guard"),
    slot("Actor.captain"),
    slot("Actor.bear", "menagerie", "menagerie"),
    slot("Actor.bear", "menagerie", "menagerie"),
  ];
  const rows = staffRows(
    slots,
    new Map([
      actor("Actor.guard"),
      actor("Actor.captain"),
      actor("Actor.bear"),
    ]),
  );

  it("is the defender repeated most, creatures aside", () => {
    expect(sharedDefender(slots, rows, false)).toBe("Actor.guard");
  });

  it("is none when the bastion has one", () => {
    expect(sharedDefender(slots, rows, true)).toBeUndefined();
  });

  it("is none when no defender is repeated", () => {
    expect(
      sharedDefender([slot("Actor.captain")], rows, false),
    ).toBeUndefined();
  });

  it("is never an actor that can't be linked", () => {
    const blocked = rows.map((r) => ({ ...r, canLink: false }));
    expect(sharedDefender(slots, blocked, false)).toBeUndefined();
  });
});

describe("guessGardenType", () => {
  it("names the type whose harvest it is", () => {
    expect(guessGardenType("rations")).toBe("food");
  });

  it("guesses nothing for an item no garden yields", () => {
    expect(guessGardenType("longsword")).toBeUndefined();
    expect(guessGardenType(undefined)).toBeUndefined();
  });
});

describe("readAdoption", () => {
  const raw = {
    characterUuid: "Actor.hero",
    orders: [{ facilityId: "smithy", order: "craft", choice: "paid" }],
    cards: [{ messageId: "m1", choice: "letGo" }],
    link: ["Actor.guard"],
    gardens: [{ facilityId: "garden", types: ["food"] }],
    extra: 1,
  };

  it("reads a request and drops what it doesn't know", () => {
    expect(readAdoption(raw)).toEqual({
      characterUuid: "Actor.hero",
      orders: [{ facilityId: "smithy", order: "craft", choice: "paid" }],
      cards: [{ messageId: "m1", choice: "letGo" }],
      link: ["Actor.guard"],
      gardens: [{ facilityId: "garden", types: ["food"] }],
    });
  });

  it("reads missing lists as empty", () => {
    expect(readAdoption({ characterUuid: "Actor.hero" })).toEqual({
      characterUuid: "Actor.hero",
      orders: [],
      cards: [],
      link: [],
      gardens: [],
    });
  });

  it.each([
    ["not an object", null],
    ["a scene", { ...raw, characterUuid: "Scene.x" }],
    [
      "an unknown choice",
      { ...raw, orders: [{ facilityId: "a", choice: "x" }] },
    ],
    [
      "Decide later sent",
      { ...raw, orders: [{ facilityId: "a", choice: "later" }] },
    ],
    ["a bad id", { ...raw, cards: [{ messageId: "m.1", choice: "owes" }] }],
    [
      "a room without its order",
      { ...raw, orders: [{ facilityId: "a", choice: "paid" }] },
    ],
    ["a twice-named room", { ...raw, orders: [raw.orders[0], raw.orders[0]] }],
    ["a compendium actor", { ...raw, link: ["Compendium.x.Actor.y"] }],
    [
      "three garden types",
      {
        ...raw,
        gardens: [{ facilityId: "g", types: ["food", "herb", "poison"] }],
      },
    ],
    [
      "an unknown garden type",
      { ...raw, gardens: [{ facilityId: "g", types: ["moss"] }] },
    ],
    [
      "a list too long",
      {
        ...raw,
        link: Array.from({ length: 200 }, (_, i) => `Actor.a${String(i)}`),
      },
    ],
  ])("refuses %s", (_label, value) => {
    expect(readAdoption(value)).toBeUndefined();
  });
});
