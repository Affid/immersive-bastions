import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  readCategoryOverrides,
  readSettings,
  registerSettings,
} from "../../src/foundry/settings.ts";

function store(values: Record<string, unknown> = {}) {
  return {
    register: vi.fn(),
    get: vi.fn((_ns: string, key: string) => values[key]),
  };
}

describe("registerSettings", () => {
  it("registers the world settings under the module's namespace", () => {
    const s = store();

    registerSettings(s);

    const keys = s.register.mock.calls.map(
      ([ns, key]) => `${String(ns)}.${String(key)}`,
    );
    expect(keys).toEqual([
      "immersive-bastions.paymentTiming",
      "immersive-bastions.deliveryTarget",
      "immersive-bastions.overlayVisibility",
      "immersive-bastions.bastionState",
      "immersive-bastions.categoryOverrides",
      "immersive-bastions.slotTable",
      "immersive-bastions.charmItems",
      "immersive-bastions.craftAllowed",
      "immersive-bastions.enforceCaps",
      "immersive-bastions.autoStaff",
      "immersive-bastions.autoMaintain",
      "immersive-bastions.rollOnAutoMaintain",
      "immersive-bastions.neglect",
      "immersive-bastions.awayPaysFromPurse",
      "immersive-bastions.applyPresets",
      "immersive-bastions.confirmEvents",
      "immersive-bastions.changeOrders",
      "immersive-bastions.eventTable",
      "immersive-bastions.setupDone",
    ]);
    expect(s.register.mock.calls[0]?.[2]).toMatchObject({
      scope: "world",
      config: true,
      default: "issue",
    });
  });

  it("keeps the slot table out of the settings list", () => {
    const s = store();

    registerSettings(s);

    const slotTable = s.register.mock.calls.find(
      ([, key]) => key === "slotTable",
    );
    expect(slotTable?.[2]).toEqual({
      scope: "world",
      config: false,
      type: Object,
      default: {},
    });
  });

  it("keeps the setup checklist's Done out of the settings list", () => {
    const s = store();

    registerSettings(s);

    const done = s.register.mock.calls.find(([, key]) => key === "setupDone");
    expect(done?.[2]).toEqual({
      scope: "world",
      config: false,
      type: Boolean,
      default: false,
    });
  });
});

describe("readSettings", () => {
  it("pays only from the purse while away, by default", () => {
    expect(readSettings(store()).awayPaysFromPurse).toBe(true);
  });

  it("holds events for a GM's confirmation by default, until switched off", () => {
    expect(readSettings(store()).confirmEvents).toBe(true);
    expect(readSettings(store({ confirmEvents: false })).confirmEvents).toBe(
      false,
    );
  });

  it("lets owners change orders until a GM locks them, by default", () => {
    expect(readSettings(store()).changeOrders).toBe(true);
    expect(readSettings(store({ changeOrders: false })).changeOrders).toBe(
      false,
    );
  });

  it("reads stored values", () => {
    expect(
      readSettings(
        store({
          paymentTiming: "completion",
          deliveryTarget: "owner",
          enforceCaps: false,
          awayPaysFromPurse: false,
        }),
      ),
    ).toEqual({
      ...DEFAULT_SETTINGS,
      paymentTiming: "completion",
      deliveryTarget: "owner",
      enforceCaps: false,
      awayPaysFromPurse: false,
    });
  });

  it("falls back to the defaults for unknown values", () => {
    expect(
      readSettings(
        store({
          paymentTiming: "never",
          deliveryTarget: 3,
          enforceCaps: "yes",
        }),
      ),
    ).toEqual(DEFAULT_SETTINGS);
  });
});

describe("readCategoryOverrides", () => {
  it("keeps entries with a known category", () => {
    expect(
      readCategoryOverrides(
        store({ categoryOverrides: { rope: "implements", odd: "weapons" } }),
      ),
    ).toEqual({ rope: "implements" });
  });

  it("is empty when nothing is stored", () => {
    expect(readCategoryOverrides(store())).toEqual({});
  });
});
