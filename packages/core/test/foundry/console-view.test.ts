import { describe, expect, it } from "vitest";
import type {
  BastionForecast,
  RoomForecast,
  RoomOutcome,
} from "../../src/domain/forecast.ts";
import { PRESENT } from "../../src/domain/turn-mode.ts";
import {
  consoleHtml,
  outcomeText,
  type ConsoleView,
} from "../../src/foundry/console-view.ts";
import type { ConsoleRow } from "../../src/foundry/forecast-read.ts";

const M = "immersive-bastions";
const T = `${M}.console`;

/** Shows each key with its data, so the tests see what was asked for. */
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}[${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")}]`
    : key;

const forecast = (patch: Partial<BastionForecast> = {}): BastionForecast => ({
  mode: "undecided",
  presence: PRESENT,
  maintains: true,
  rollsEvent: true,
  eventRolled: false,
  idleTurns: 0,
  neglect: "none",
  abandoned: false,
  unpaid: { count: 0, totalGp: 0 },
  locked: 0,
  undelivered: 0,
  rooms: [],
  ...patch,
});

const row = (patch: Partial<ConsoleRow> = {}): ConsoleRow => ({
  uuid: "Actor.hero",
  name: "Hero",
  forecast: forecast(),
  ...patch,
});

const view = (patch: Partial<ConsoleView> = {}): ConsoleView => ({
  rows: [row()],
  days: 7,
  open: new Set(),
  ...patch,
});

describe("outcomeText", () => {
  const cases: [RoomOutcome, string][] = [
    [
      { kind: "awaiting", order: "craft" },
      `${T}.outcome.awaiting[order=DND5E.FACILITY.Orders.craft.inf]`,
    ],
    [{ kind: "repair", paused: "" }, `${T}.outcome.repair`],
    [
      { kind: "repair", paused: "trade" },
      `${T}.outcome.repairPaused[order=DND5E.FACILITY.Orders.trade.inf]`,
    ],
    [{ kind: "idle", maintain: true }, `${T}.outcome.idleMaintain`],
    [{ kind: "idle", maintain: false }, `${T}.outcome.idle`],
    [
      { kind: "progress", order: "research", daysLeft: 3 },
      `${T}.outcome.progress[order=DND5E.FACILITY.Orders.research.inf,days=3]`,
    ],
    [
      { kind: "complete", order: "enlarge", items: [], gold: 0, owedGp: 0 },
      `${T}.outcome.complete[order=DND5E.FACILITY.Orders.enlarge.inf]`,
    ],
  ];

  it.each(cases)("describes %o", (outcome, text) => {
    expect(outcomeText(outcome, l)).toBe(text);
  });

  it("lists what a finished order hands over, and what it waits for", () => {
    // Arrange
    const outcome: RoomOutcome = {
      kind: "complete",
      order: "craft",
      items: [{ name: "Longsword", quantity: 2 }],
      gold: 15,
      owedGp: 40,
    };

    // Act
    const text = outcomeText(outcome, l);

    // Assert
    expect(text).toBe(
      `${T}.outcome.completeWith[order=DND5E.FACILITY.Orders.craft.inf,result=${T}.item[quantity=2,name=Longsword], 15 ${M}.coins.gp] ${T}.outcome.owed[gold=40]`,
    );
  });
});

describe("consoleHtml", () => {
  it("says how long the next turn is and offers dnd5e's turn", () => {
    const html = consoleHtml(view({ days: 10 }), l);

    expect(html).toContain(`${T}.intro[days=10]`);
    expect(html).toContain(`data-ib-console="advance"`);
  });

  it("says so when no character has a bastion", () => {
    const html = consoleHtml(view({ rows: [] }), l);

    expect(html).toContain(`${T}.empty`);
    expect(html).not.toContain("<details");
  });

  it("offers each character's Bastion window when it can be opened", () => {
    const withWindow = consoleHtml(view({ rows: [row()], bastion: true }), l);
    const without = consoleHtml(view({ rows: [row()] }), l);

    expect(withWindow).toContain('data-ib-bastion="Actor.hero"');
    expect(without).not.toContain("data-ib-bastion");
  });

  it("offers each character's roster when it can be opened", () => {
    const withRoster = consoleHtml(view({ rows: [row()], roster: true }), l);
    const without = consoleHtml(view({ rows: [row()] }), l);

    expect(withRoster).toContain('data-ib-roster="Actor.hero"');
    expect(without).not.toContain("data-ib-roster");
  });

  it("gives each character a row that remembers being open", () => {
    // Arrange
    const rows = [row(), row({ uuid: "Actor.aria", name: "Aria" })];

    // Act
    const html = consoleHtml(view({ rows, open: new Set(["Actor.aria"]) }), l);

    // Assert
    expect(html).toContain(`<details data-ib-row="Actor.hero">`);
    expect(html).toContain(`<details data-ib-row="Actor.aria" open>`);
  });

  it("escapes names chosen by players", () => {
    // Arrange
    const room: RoomForecast = {
      id: "f1",
      name: `<img src=x onerror="alert(1)">`,
      locked: false,
      outcome: { kind: "idle", maintain: false },
    };
    const rows = [
      row({
        uuid: `Actor."x`,
        name: "<b>Bold</b>",
        forecast: forecast({ rooms: [room] }),
      }),
    ];

    // Act
    const html = consoleHtml(view({ rows }), l);

    // Assert
    expect(html).not.toContain("<b>Bold");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;b&gt;Bold&lt;/b&gt;");
    expect(html).toContain(`data-ib-row="Actor.&quot;x"`);
  });

  it("explains a character whose bastion isn't set up", () => {
    const bare: ConsoleRow = { uuid: "Actor.hero", name: "Hero" };

    const html = consoleHtml(view({ rows: [bare] }), l);

    expect(html).toContain(`${T}.noBastion`);
  });

  it("states the turn, how it ends, and what's owed", () => {
    // Arrange
    const rows = [
      row({
        forecast: forecast({
          presence: {
            away: true,
            canCommunicate: true,
            outOfCommission: false,
          },
          unpaid: { count: 2, totalGp: 80 },
          locked: 1,
          undelivered: 1,
        }),
      }),
    ];

    // Act
    const html = consoleHtml(view({ rows }), l);

    // Assert
    expect(html).toContain(`${T}.turn.undecided`);
    expect(html).toContain(`${T}.end.maintainRoll`);
    expect(html).toContain(`${T}.presence.awayInTouch`);
    expect(html).toContain(`${T}.unpaid[count=2,gold=80]`);
    expect(html).toContain(`${T}.locked[count=1]`);
    expect(html).toContain(`${T}.undelivered[count=1]`);
  });

  it("leaves out what doesn't apply", () => {
    const html = consoleHtml(view(), l);

    expect(html).toContain(`${T}.presence.present`);
    expect(html).not.toContain(`${T}.unpaid`);
    expect(html).not.toContain(`${T}.locked`);
    expect(html).not.toContain(`${T}.undelivered`);
    expect(html).not.toContain(`${T}.neglect`);
    expect(html).not.toContain(`${T}.eventRolled`);
  });

  it.each([
    [{ maintains: true, rollsEvent: false }, `${T}.end.maintain`],
    [{ maintains: false, rollsEvent: false }, `${T}.end.none`],
  ])("says how a turn ends: %o", (patch, text) => {
    const html = consoleHtml(
      view({ rows: [row({ forecast: forecast(patch) })] }),
      l,
    );

    expect(html).toContain(text);
  });

  it("warns about neglect, and about a rolled event", () => {
    // Arrange
    const rows = [
      row({
        forecast: forecast({
          presence: { ...PRESENT, outOfCommission: true },
          idleTurns: 4,
          neglect: "warn",
          eventRolled: true,
        }),
      }),
    ];

    // Act
    const html = consoleHtml(view({ rows }), l);

    // Assert
    expect(html).toContain(`${T}.presence.outOfCommission`);
    expect(html).toContain(`${T}.neglect.count[count=4]`);
    expect(html).toContain(`${T}.neglect.warn`);
    expect(html).toContain(`${T}.eventRolled`);
  });

  it("says an abandoned bastion is abandoned, not about to be", () => {
    // Arrange
    const rows = [
      row({ forecast: forecast({ abandoned: true, neglect: "abandon" }) }),
    ];

    // Act
    const html = consoleHtml(view({ rows }), l);

    // Assert
    expect(html).toContain(`${T}.neglect.abandoned`);
    expect(html).not.toContain(`${T}.neglect.abandon<`);
  });

  it("shows each room's next turn, and a room locked by unpaid work", () => {
    // Arrange
    const rooms: RoomForecast[] = [
      {
        id: "a",
        name: "Library",
        locked: true,
        outcome: { kind: "idle", maintain: true },
      },
    ];

    // Act
    const html = consoleHtml(
      view({ rows: [row({ forecast: forecast({ rooms }) })] }),
      l,
    );

    // Assert
    expect(html).toContain("Library");
    expect(html).toContain(`${T}.outcome.idleMaintain`);
    expect(html).toContain(`${T}.outcome.locked`);
  });
});
