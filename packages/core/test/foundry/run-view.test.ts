import { describe, expect, it } from "vitest";
import type { OwnerPreview } from "../../src/domain/run.ts";
import {
  doneHtml,
  runningHtml,
  runSetupHtml,
  type RunSetupView,
} from "../../src/foundry/run-view.ts";

const M = "immersive-bastions";
const T = `${M}.run`;

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}[${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")}]`
    : key;

const preview = (patch: Partial<OwnerPreview> = {}): OwnerPreview => ({
  givesOrders: true,
  orders: [{ room: "Smithy", label: "Craft: Longsword", week: 1, costGp: 7 }],
  totalGp: 7,
  moneyGp: 100,
  shortGp: 0,
  held: [],
  ...patch,
});

const view = (patch: Partial<RunSetupView> = {}): RunSetupView => ({
  weeks: "4",
  moveClock: false,
  calendar: false,
  turnDays: 7,
  owners: [
    {
      uuid: "Actor.a",
      name: "Aria",
      availability: "present",
      preview: preview(),
    },
  ],
  ...patch,
});

describe("runSetupHtml", () => {
  it("asks how many weeks, offering to move the clock in manual mode", () => {
    const html = runSetupHtml(view(), l);

    expect(html).toMatch(/name="weeks"[^>]*min="1"[^>]*max="60"[^>]*value="4"/);
    expect(html).toContain(`name="moveClock"`);
    expect(html).toContain(`${T}.play[weeks=4]`);
  });

  it("says the clock moves in calendar mode, with no checkbox", () => {
    const html = runSetupHtml(view({ calendar: true }), l);

    expect(html).toContain(`${T}.calendar[days=7]`);
    expect(html).not.toContain(`name="moveClock"`);
  });

  it("offers each owner's availability, the current one chosen", () => {
    const owners = [
      {
        uuid: "Actor.a",
        name: "Aria",
        availability: "away" as const,
        preview: preview({ givesOrders: false, orders: [], totalGp: 0 }),
      },
    ];

    const html = runSetupHtml(view({ owners }), l);

    expect(html).toContain(`data-ib-run-owner="Actor.a"`);
    expect(html).toContain(
      `<option value="away" selected>${T}.availability.away</option>`,
    );
    expect(html).toContain(`${T}.preview.maintains`);
  });

  it("previews the orders by week, and a shortfall before the run", () => {
    const owners = [
      {
        uuid: "Actor.a",
        name: "Aria",
        availability: "present" as const,
        preview: preview({
          totalGp: 120,
          moneyGp: 100,
          shortGp: 20,
          held: ["Library"],
        }),
      },
    ];

    const html = runSetupHtml(view({ owners }), l);

    expect(html).toContain(
      `${T}.preview.order[week=1,room=Smithy,label=Craft: Longsword,gold=7]`,
    );
    expect(html).toContain(`${T}.preview.totals[count=1,gold=120,money=100]`);
    expect(html).toContain(`${T}.preview.short[gold=20]`);
    expect(html).toContain(`${T}.preview.held[rooms=Library]`);
  });

  it("names each owner's list by the character, for screen readers", () => {
    const html = runSetupHtml(view(), l);

    expect(html).toContain(
      `<select data-ib-run-owner="Actor.a" aria-label="${T}.where[name=Aria]">`,
    );
  });

  it("lays out with the shared classes, no styles of its own, and marks what typing changes", () => {
    const html = runSetupHtml(view(), l);

    // Only the weeks field's width, which no shared class sets.
    expect(html.replace('style="width: 5em"', "")).not.toContain("style=");
    expect(html).toMatch(/^<div class="ib-panel">/);
    expect(html).toContain('<div class="ib-row">');
    expect(html).toContain('<ul class="ib-facts">');
    expect(html).toContain('<div data-ib-run-preview="Actor.a">');
    expect(html).toContain(`<span data-ib-run-label>${T}.play[weeks=4]</span>`);
    expect(html).toMatch(/<p class="hint" data-ib-run-bad hidden>/);
    expect(html).toMatch(/name="weeks" data-ib-run-weeks/);
  });

  it("can't play an impossible number of weeks", () => {
    const html = runSetupHtml(view({ weeks: "99" }), l);

    expect(html).toMatch(/data-ib-run="play"[^>]*disabled/);
    expect(html).toContain('class="ib-btn ib-primary" data-ib-run="play"');
    expect(html).toContain(`${T}.badWeeks`);
  });

  it("says so when no character has a bastion", () => {
    const html = runSetupHtml(view({ owners: [] }), l);

    expect(html).toContain(`${M}.console.empty`);
    expect(html).toMatch(/data-ib-run="play"[^>]*disabled/);
  });

  it("escapes names and labels chosen by players", () => {
    const owners = [
      {
        uuid: "Actor.a",
        name: "<b>Aria</b>",
        availability: "present" as const,
        preview: preview({
          orders: [{ room: "<i>R</i>", label: "<img>", week: 1, costGp: 0 }],
        }),
      },
    ];

    const html = runSetupHtml(view({ owners }), l);

    expect(html).not.toMatch(/<b>|<i>|<img>/);
  });
});

describe("runSetupHtml after a clock jump", () => {
  it("says the time has passed, and offers no clock in manual mode", () => {
    const html = runSetupHtml(view({ jump: { days: 21 } }), l);

    expect(html).toContain(`${T}.jump.passed[days=21]`);
    expect(html).toContain(`${T}.jump.manual`);
    expect(html).not.toContain(`name="moveClock"`);
    expect(html).toContain(`${T}.preview.order`);
  });

  it("says only the turns' ends are played in calendar mode, with no orders", () => {
    const html = runSetupHtml(view({ calendar: true, jump: { days: 21 } }), l);

    expect(html).toContain(`${T}.jump.calendar`);
    expect(html).not.toContain(`${T}.calendar[`);
    expect(html).toContain(`${T}.preview.noOrders`);
    expect(html).not.toContain(`${T}.preview.order`);
  });
});

describe("runningHtml", () => {
  it("shows the week being played, and a stop button", () => {
    const html = runningHtml(2, 5, false, l);

    expect(html).toContain(`${T}.running[week=2,weeks=5]`);
    expect(html).toMatch(/data-ib-run="stop"(?![^>]*disabled)/);
    expect(html).toContain('class="ib-btn" data-ib-run="stop"');
  });

  it("disables the stop button once pressed", () => {
    expect(runningHtml(2, 5, true, l)).toMatch(
      /data-ib-run="stop"[^>]*disabled/,
    );
  });
});

describe("doneHtml", () => {
  it.each([
    [{ kind: "done", weeks: 3 } as const, `${T}.result.done[weeks=3]`],
    [{ kind: "stopped", weeks: 1 } as const, `${T}.result.stopped[weeks=1]`],
    [{ kind: "busy" } as const, `${T}.result.busy`],
  ])("says how it went: %o", (result, text) => {
    const html = doneHtml(result, l);

    expect(html).toContain(text);
    expect(html).toContain(`class="ib-btn" data-ib-run="back"`);
  });

  it("names the error of a failed run, escaped", () => {
    const html = doneHtml(
      { kind: "failed", weeks: 2, error: new Error("<b>broken</b>") },
      l,
    );

    expect(html).toContain(
      `${T}.result.failed[weeks=2,error=&lt;b&gt;broken&lt;/b&gt;]`,
    );
  });
});
