import { describe, expect, it } from "vitest";
import type { WeekRecord } from "../../src/foundry/run-week.ts";
import { summaryCardData, summaryHtml } from "../../src/foundry/run-summary.ts";

const M = "immersive-bastions";
const T = `${M}.run.summary`;

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}[${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")}]`
    : key;

const week = (patch: Partial<WeekRecord> = {}): WeekRecord => ({
  week: 1,
  issued: [],
  completed: [],
  paidGp: 0,
  events: [],
  notes: [],
  played: true,
  ...patch,
});

describe("summaryHtml", () => {
  it("says how many weeks were played, and what each did", () => {
    // Arrange
    const weeks = [
      week({
        issued: ["Smithy: Craft"],
        completed: ["Library: Research completes."],
        paidGp: 15,
        events: ["All is well"],
        notes: ["Skipped"],
      }),
      week({ week: 2 }),
    ];

    // Act
    const html = summaryHtml("Aria", weeks, l);

    // Assert
    expect(html).toContain(`${T}.title[name=Aria,weeks=2]`);
    expect(html).toContain(`${T}.week[week=1]`);
    expect(html).toContain(`${T}.issued[list=Smithy: Craft]`);
    expect(html).toContain(`${T}.completed[list=Library: Research completes.]`);
    expect(html).toContain(`${T}.paid[gold=15]`);
    expect(html).toContain(`${T}.events[list=All is well]`);
    expect(html).toContain("Skipped");
    expect(html).toContain(`${T}.quiet`);
    expect(html).toContain(`${T}.total[gold=15]`);
  });

  it("marks a week the run stopped in, and leaves it out of the count", () => {
    const weeks = [
      week(),
      week({ week: 2, played: false, issued: ["Smithy: Craft"] }),
    ];

    const html = summaryHtml("Aria", weeks, l);

    expect(html).toContain(`${T}.title[name=Aria,weeks=1]`);
    expect(html).toContain(`${T}.unplayed[week=2]`);
  });

  it("escapes names and texts chosen by players", () => {
    const html = summaryHtml(
      "<b>Aria</b>",
      [week({ issued: ["<img src=x>"] })],
      l,
    );

    expect(html).not.toContain("<b>Aria");
    expect(html).not.toContain("<img");
  });
});

describe("summaryCardData", () => {
  it("is whispered to the owners and the GMs, marked as the module's", () => {
    // Arrange
    const character = { uuid: "Actor.a", name: "Aria" };

    // Act
    const data = summaryCardData(character, [week()], ["gm", "owner"], l);

    // Assert
    expect(data).toMatchObject({
      whisper: ["gm", "owner"],
      speaker: { alias: "Aria" },
      flags: { [M]: { card: "run-summary", actorUuid: "Actor.a" } },
    });
  });
});
