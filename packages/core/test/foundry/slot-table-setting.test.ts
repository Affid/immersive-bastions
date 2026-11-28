import { describe, expect, it, vi } from "vitest";
import { RULES_SLOT_TABLE } from "../../src/domain/slot-table.ts";
import { readSlotTableSetting } from "../../src/foundry/slot-table-setting.ts";

function store(values: Record<string, unknown> = {}) {
  return {
    register: vi.fn(),
    get: vi.fn((_ns: string, key: string) => values[key]),
  };
}

describe("readSlotTableSetting", () => {
  it("reads the GM's stored table", () => {
    const table = { pub: { vast: { hirelings: 6, defenders: null } } };

    expect(readSlotTableSetting(store({ slotTable: { table } }))).toEqual(
      table,
    );
  });

  it("keeps an empty stored table: every room keeps its counts", () => {
    expect(readSlotTableSetting(store({ slotTable: { table: {} } }))).toEqual(
      {},
    );
  });

  it("means the rules' table when unset, reset or unreadable", () => {
    for (const slotTable of [undefined, {}, null, "pub", { table: [1] }])
      expect(readSlotTableSetting(store({ slotTable }))).toBe(RULES_SLOT_TABLE);
  });
});
