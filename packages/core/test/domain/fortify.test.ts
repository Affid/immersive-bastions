import { describe, expect, it } from "vitest";
import {
  MEDITATION_DAYS,
  meditate,
  pickSaves,
  readMeditation,
} from "../../src/domain/fortify.ts";

describe("pickSaves", () => {
  it("takes the first two different faces of the d6", () => {
    expect(pickSaves([3, 3, 3, 5])).toEqual(["con", "wis"]);
    expect(pickSaves([1, 6])).toEqual(["str", "cha"]);
  });

  it("fills in the first saves not taken when the dice run out", () => {
    expect(pickSaves([2, 2])).toEqual(["dex", "str"]);
    expect(pickSaves([])).toEqual(["str", "dex"]);
    expect(pickSaves([9, 0, Number.NaN])).toEqual(["str", "dex"]);
  });
});

describe("meditate", () => {
  const started = { facilityId: "f1", days: 0, startedAt: 10 };

  it("counts the days and finishes at seven", () => {
    expect(meditate(started, 3)).toEqual({
      kind: "going",
      meditation: { ...started, days: 3 },
    });
    expect(meditate({ ...started, days: 5 }, 2)).toEqual({ kind: "done" });
    expect(meditate({ ...started, days: 5 }, 30)).toEqual({ kind: "done" });
    expect(MEDITATION_DAYS).toBe(7);
  });

  it("ignores advances of no days", () => {
    expect(meditate(started, 0)).toEqual({
      kind: "going",
      meditation: started,
    });
    expect(meditate(started, Number.NaN)).toEqual({
      kind: "going",
      meditation: started,
    });
  });
});

describe("readMeditation", () => {
  it("reads a meditation and refuses broken data", () => {
    expect(readMeditation({ facilityId: "f1", days: 2, startedAt: 5 })).toEqual(
      {
        facilityId: "f1",
        days: 2,
        startedAt: 5,
      },
    );
    expect(
      readMeditation({ facilityId: "bad id", days: 2, startedAt: 5 }),
    ).toBeUndefined();
    expect(
      readMeditation({ facilityId: "f1", days: -1, startedAt: 5 }),
    ).toBeUndefined();
    expect(readMeditation({ facilityId: "f1", days: 2 })).toBeUndefined();
    expect(readMeditation(null)).toBeUndefined();
  });
});
