import type { Snapshot } from "../../src/domain/turn-diff.ts";
import type { Coins } from "../../src/domain/turn-undo.ts";

/** A bastion before and after a turn, for the turn log's tests. */

export const FAC = "facility00000001";
export const ITEM = "item000000000001";
export const NEW_ITEM = "item000000000002";
export const STAFF = "staff00000000001";
export const NEW_STAFF = "staff00000000002";
export const EFFECT = "effect0000000001";
export const NEW_EFFECT = "effect0000000002";
export const JOURNAL = "journal000000001";
export const PAGE = "page000000000001";
export const CARD = "card000000000001";
export const CONTAINER = "container0000001";

export const coins = (gp: number): Coins => ({
  pp: 0,
  gp,
  ep: 0,
  sp: 0,
  cp: 0,
});

/** A bastion before a turn: a Smithy crafting, one stored item. */
export function before(): Snapshot {
  return {
    flags: {
      turn: { index: 3, lastTurnAt: 100 },
      turnRecord: { mode: "orders", eventRolled: false, idleTurns: 0 },
      ledger: { e1: { id: "e1", status: "paid" } },
      orderRecords: { [FAC]: { order: "craft" } },
    },
    purse: coins(10),
    coins: coins(5),
    bastionItems: {
      [ITEM]: { name: "Rope", type: "loot", quantity: 1, container: null },
    },
    characterItems: {},
    facilities: {
      [FAC]: {
        name: "Smithy",
        data: {
          system: {
            progress: { value: 6, max: 7, order: "craft", paid: true },
            craft: { item: "Compendium.x.Item.y", quantity: 2 },
            disabled: false,
            defenders: { value: [] },
          },
          flags: { "immersive-bastions": {} },
        },
      },
    },
    effects: {
      [EFFECT]: {
        name: "Fortified",
        flags: { benefit: { slot: "fortify" } },
        data: { _id: EFFECT, name: "Fortified", flags: {} },
      },
    },
    staff: {
      [STAFF]: { name: "Ann", flags: { role: "hireling", ownerUuid: "A" } },
    },
    gm: { turn: 3, rolledFor: 2, idleTurns: 0, abandoned: false },
    pages: {},
    cards: {},
  };
}

/** The same bastion after the turn: the craft finished and was delivered. */
export function after(): Snapshot {
  const b = before();
  return {
    ...b,
    flags: {
      turn: { index: 4, lastTurnAt: 200 },
      turnRecord: { mode: "undecided", eventRolled: false, idleTurns: 0 },
      ledger: {
        e1: { id: "e1", status: "paid" },
        e2: { id: "e2", status: "paid", source: "upkeep" },
      },
    },
    purse: coins(40),
    bastionItems: {
      [ITEM]: { name: "Rope", type: "loot", quantity: 3, container: null },
      [NEW_ITEM]: {
        name: "Longsword",
        type: "weapon",
        quantity: 2,
        container: FAC,
      },
      [CONTAINER]: {
        name: "Smithy",
        type: "container",
        quantity: 1,
        container: null,
      },
    },
    facilities: {
      [FAC]: {
        name: "Smithy",
        data: {
          system: {
            progress: { value: 0, max: null, order: "", paid: false },
            craft: { item: null, quantity: 2 },
            disabled: false,
            defenders: { value: [] },
          },
          flags: { "immersive-bastions": {} },
        },
      },
    },
    effects: {
      [NEW_EFFECT]: {
        name: "Fortify Self",
        flags: { benefit: { slot: "fortify" } },
        data: { _id: NEW_EFFECT, name: "Fortify Self", flags: { x: 1 } },
      },
    },
    staff: {
      [STAFF]: { name: "Ann", flags: { role: "hireling", ownerUuid: "A" } },
      [NEW_STAFF]: {
        name: "Bear",
        flags: { role: "creature", ownerUuid: "A" },
      },
    },
    gm: { turn: 4, rolledFor: 3, idleTurns: 0, abandoned: false },
    pages: {
      [`${JOURNAL}.${PAGE}`]: { name: "Dragons", text: "", shown: false },
    },
    cards: { [CARD]: { left: true } },
  };
}
