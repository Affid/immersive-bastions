import { describe, expect, it } from "vitest";
import {
  hirelingName,
  HIRELING_NAMES,
  missingHirelings,
  recruitedDefenders,
} from "../../src/domain/staff.ts";

describe("missingHirelings", () => {
  it("fills a room's free slots", () => {
    expect(missingHirelings(1, 3)).toBe(2);
  });

  it("adds none to a full room, an overfull one or one without slots", () => {
    expect(missingHirelings(2, 2)).toBe(0);
    expect(missingHirelings(5, 2)).toBe(0);
    expect(missingHirelings(0, null)).toBe(0);
  });
});

describe("recruitedDefenders", () => {
  it("recruits four, within the room's capacity", () => {
    expect(recruitedDefenders(0, 12)).toBe(4);
    expect(recruitedDefenders(10, 12)).toBe(2);
    expect(recruitedDefenders(12, 12)).toBe(0);
    expect(recruitedDefenders(0, null)).toBe(0);
  });
});

describe("hirelingName", () => {
  it("picks a name from the list for any index", () => {
    expect(hirelingName(0)).toBe(HIRELING_NAMES[0]);
    expect(HIRELING_NAMES).toContain(hirelingName(1000));
    expect(HIRELING_NAMES).toContain(hirelingName(-3));
  });
});
