import { describe, expect, it } from "vitest";
import type {
  BastionForecast,
  RoomForecast,
} from "../../src/domain/forecast.ts";
import { PRESENT } from "../../src/domain/turn-mode.ts";
import {
  consoleHtml,
  type ConsoleView,
} from "../../src/foundry/console-view.ts";
import type { ConsoleRow } from "../../src/foundry/forecast-read.ts";
import { checkSetup, type SetupFacts } from "../../src/domain/setup-check.ts";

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
  choices: 0,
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

describe("consoleHtml", () => {
  it("offers the adoption wizard when it can open", () => {
    expect(consoleHtml(view({ adopt: true }), l)).toContain(
      'data-ib-console="adopt"',
    );
    expect(consoleHtml(view(), l)).not.toContain('data-ib-console="adopt"');
  });

  it("says how long the next turn is and offers dnd5e's turn", () => {
    const html = consoleHtml(view({ days: 10 }), l);

    expect(html).toContain(`${T}.intro[days=10]`);
    expect(html).toContain(`data-ib-console="advance"`);
  });

  it("says so when no character has a bastion", () => {
    const html = consoleHtml(view({ rows: [] }), l);

    expect(html).toContain(`${T}.empty`);
    expect(html).not.toContain("data-ib-row");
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
    expect(html).toContain(
      `<details class="ib-prow" data-ib-row="Actor.hero">`,
    );
    expect(html).toContain(
      `<details class="ib-prow" data-ib-row="Actor.aria" open>`,
    );
  });

  it("lists each caster visiting the character's bastion with its row's facts", () => {
    // Arrange
    const visiting = {
      ...row(),
      visits: [{ id: "c1", room: "Circle <b>", daysLeft: 7 }],
    };

    // Act
    const html = consoleHtml(view({ rows: [visiting, row()] }), l);

    // Assert
    expect(html).toContain(`<li>${T}.visit[room=Circle &lt;b&gt;,days=7]</li>`);
    expect(html.match(/console\.visit\[/g)).toHaveLength(1);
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
          choices: 2,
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
    expect(html).toContain(`${T}.choices[count=2]`);
  });

  it("leaves out what doesn't apply", () => {
    const html = consoleHtml(view(), l);

    expect(html).toContain(`${T}.presence.present`);
    expect(html).not.toContain(`${T}.unpaid`);
    expect(html).not.toContain(`${T}.locked`);
    expect(html).not.toContain(`${T}.undelivered`);
    expect(html).not.toContain(`${T}.neglect`);
    expect(html).not.toContain(`${T}.eventRolled`);
    expect(html).not.toContain(`${T}.choices`);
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

  it("draws in the module's shared style, with no inline styles", () => {
    // Arrange
    const rooms: RoomForecast[] = [
      {
        id: "a",
        name: "Library",
        locked: false,
        outcome: { kind: "idle", maintain: true },
      },
    ];

    // Act
    const html = consoleHtml(
      view({ rows: [row({ forecast: forecast({ rooms }) })] }),
      l,
    );

    // Assert
    expect(html).not.toContain("style=");
    expect(html).toContain('<table class="ib-table">');
  });
});

describe("research waiting for the GM", () => {
  it("counts it on the row and lists it with the GM's buttons", () => {
    // Arrange
    const research = [
      {
        id: "r1",
        kind: "lore" as const,
        facilityId: "f1",
        room: "Library",
        topic: "Vecna",
        pageUuid: "JournalEntry.j.JournalEntryPage.p",
        turn: 1,
        at: 1,
      },
    ];

    // Act
    const html = consoleHtml(view({ rows: [{ ...row(), research }] }), l);

    // Assert
    expect(html).toContain(`${T}.badge.gm[count=1]`);
    expect(html).toContain(`${M}.research.panel.gm`);
    expect(html).toContain('data-ib-research="answered"');
    expect(html).toContain('data-ib-character="Actor.hero"');
  });

  it("shows nothing when none waits", () => {
    expect(consoleHtml(view(), l)).not.toContain("research");
  });
});

describe("benefits on a row", () => {
  it("counts waiting trainings and shows a meditation's days", () => {
    // Act
    const html = consoleHtml(
      view({
        rows: [
          { ...row(), trainings: 2, meditation: { room: "Chamber", days: 4 } },
        ],
      }),
      l,
    );

    // Assert
    expect(html).toContain(`${T}.trainings[count=2]`);
    expect(html).toContain(`${T}.meditation[room=Chamber,days=4]`);
  });
});

describe("events held for the GM", () => {
  const held = [{ id: "h1", event: "attack" as const }];

  it("counts them on the row and lists them with Apply and Dismiss", () => {
    // Act
    const html = consoleHtml(view({ rows: [{ ...row(), held }] }), l);

    // Assert
    expect(html).toContain(`${T}.heldCount[count=1]`);
    expect(html).toContain(`${T}.held`);
    expect(html).toContain(`${M}.events.names.attack`);
    expect(html).toContain('data-ib-choice="apply" data-ib-choice-id="h1"');
    expect(html).toContain('data-ib-choice="decline" data-ib-choice-id="h1"');
    expect(html).toContain(`${M}.events.buttons.dismiss`);
  });

  it("offers Apply all only while an event is held", () => {
    const some = consoleHtml(view({ rows: [{ ...row(), held }] }), l);
    const none = consoleHtml(view(), l);

    expect(some).toContain('data-ib-console="apply-all"');
    expect(none).not.toContain("apply-all");
    expect(none).not.toContain(`${T}.held`);
  });
});

describe("the setup checklist", () => {
  const setupFacts = (patch: Partial<SetupFacts> = {}): SetupFacts => ({
    bastionsOn: true,
    turnDays: 7,
    calendar: false,
    facilities: {
      open: ["Bastions"],
      hidden: [],
      excluded: [],
      worldItems: false,
      dmgOff: false,
    },
    eventTable: { kind: "own" },
    confirmEvents: true,
    ...patch,
  });
  const setup = (shown: boolean, patch: Partial<SetupFacts> = {}) => {
    const f = setupFacts(patch);
    return { check: checkSetup(f), shown, bastionsOn: f.bastionsOn };
  };

  it("comes first while it shows, with no Setup button", () => {
    // Act
    const html = consoleHtml(view({ setup: setup(true) }), l);

    // Assert
    expect(html).toContain('class="ib-card ib-setup"');
    expect(html.indexOf("ib-setup")).toBeLessThan(
      html.indexOf('data-ib-console="advance"'),
    );
    expect(html).not.toContain('data-ib-console="setup"');
  });

  it("gives way to a Setup button once hidden", () => {
    // Act
    const html = consoleHtml(view({ setup: setup(false) }), l);

    // Assert
    expect(html).not.toContain("ib-setup");
    expect(html).toContain('data-ib-console="setup"');
    expect(html).toContain(`${T}.setup.show`);
  });

  it("shows only the checklist while bastions are off", () => {
    // Act
    const html = consoleHtml(
      view({ setup: setup(true, { bastionsOn: false }) }),
      l,
    );

    // Assert
    expect(html).toContain("ib-setup");
    expect(html).toContain(`${T}.setup.off`);
    expect(html).not.toContain('data-ib-console="advance"');
    expect(html).not.toContain("data-ib-row");
  });
});

describe("a character's row", () => {
  it("puts the portrait, the bastion's name and what waits in its head", () => {
    // Arrange
    const r = {
      img: "portraits/hero.webp",
      bastionName: "Hero's <Keep>",
      ...row({
        forecast: forecast({
          mode: "orders",
          presence: {
            away: true,
            canCommunicate: false,
            outOfCommission: false,
          },
          unpaid: { count: 1, totalGp: 25 },
          neglect: "warn",
          choices: 1,
        }),
      }),
      held: [{ id: "h1", event: "attack" as const }],
      trainings: 1,
      restChoices: 1,
    };

    // Act
    const html = consoleHtml(view({ rows: [r] }), l);
    const start = html.indexOf('<summary class="ib-phead">');
    const head = html.slice(start, html.indexOf("</summary>", start));

    // Assert
    expect(head).toContain(
      '<img class="ib-avatar" src="portraits/hero.webp" alt="">',
    );
    expect(head).toContain("Hero&#39;s &lt;Keep&gt;");
    expect(head).toContain(`${T}.turn.orders`);
    expect(head).toContain(`${T}.presence.away`);
    expect(head).toContain(`${T}.badge.unpaid[gold=25]`);
    expect(head).toContain(`${T}.heldCount[count=1]`);
    expect(head).toContain(`${T}.badge.owner[count=3]`);
    expect(head).toContain(`${T}.badge.warn`);
    expect(head).not.toContain("<button");
  });

  it("shows a quiet bastion with its mode alone", () => {
    // Act
    const html = consoleHtml(view(), l);
    const start = html.indexOf('<summary class="ib-phead">');
    const head = html.slice(start, html.indexOf("</summary>", start));

    // Assert
    expect(head.match(/ib-badge/g)).toHaveLength(1);
  });

  it("says an abandoned bastion is abandoned", () => {
    // Act
    const html = consoleHtml(
      view({ rows: [row({ forecast: forecast({ abandoned: true }) })] }),
      l,
    );

    // Assert
    expect(html).toContain(`${T}.badge.abandoned`);
  });
});

describe("the console's guidance", () => {
  const setupView = (shown: boolean, calendar = false) => ({
    check: checkSetup({
      bastionsOn: true,
      turnDays: 7,
      calendar,
      facilities: {
        open: ["Bastions"],
        hidden: [],
        excluded: [],
        worldItems: false,
        dmgOff: false,
      },
      eventTable: { kind: "own" },
      confirmEvents: true,
    }),
    shown,
    bastionsOn: true,
    calendar,
  });

  it("explains a bastion turn in three steps, open while the checklist shows", () => {
    // Act
    const open = consoleHtml(view({ setup: setupView(true) }), l);
    const folded = consoleHtml(view({ setup: setupView(false) }), l);

    // Assert
    expect(open).toContain(`<details class="ib-card ib-how" data-ib-how open>`);
    expect(folded).toContain(`<details class="ib-card ib-how" data-ib-how>`);
    for (const key of ["orders", "check", "end"])
      expect(open).toContain(`${T}.how.${key}.title`);
    expect(open).toContain(`${T}.how.end.manual`);
  });

  it("follows the GM's own choice to open or fold the steps", () => {
    // Act
    const html = consoleHtml(
      view({ setup: setupView(false), howOpen: true }),
      l,
    );

    // Assert
    expect(html).toContain(`data-ib-how open>`);
  });

  it("says how a bastion turn ends with dnd5e's calendar on", () => {
    // Act
    const html = consoleHtml(view({ setup: setupView(true, true) }), l);

    // Assert
    expect(html).toContain(`${T}.how.end.calendar`);
  });

  it("puts Setup and Adoption last in the second row, a grid they share", () => {
    // Act
    const html = consoleHtml(
      view({
        setup: setupView(false),
        adopt: true,
        undo: { available: true, open: false },
      }),
      l,
    );

    // Assert
    expect(html).toMatch(
      /<div class="ib-bar"><button[^>]*data-ib-console="undo"[^]*?<\/button><button[^>]*data-ib-console="setup"[^]*?<\/button><button[^>]*data-ib-console="adopt"[^]*?<\/button><\/div>/,
    );
    expect(html).not.toMatch(/<span class="ib-row ib-end"><button/);
  });

  it("puts Advance and Play in the toolbar's first row, the rest in a second", () => {
    // Act
    const html = consoleHtml(
      view({
        run: true,
        lockAll: true,
        adopt: true,
        undo: { available: true, open: false },
      }),
      l,
    );

    // Assert
    expect(html).toMatch(
      /<div class="ib-row"><button[^>]*data-ib-console="advance"[^]*?<button[^>]*data-ib-console="run"[^]*?<\/button><\/div><div class="ib-bar"><button[^>]*data-ib-console="undo"[^]*?data-ib-console="lock"[^]*?data-ib-console="adopt"[^]*?<\/button><\/div>/,
    );
  });

  it("leaves out the second row when nothing goes in it", () => {
    // Act
    const html = consoleHtml(view({ run: true }), l);

    // Assert
    expect(html).toMatch(
      /data-ib-console="run"[^>]*>[^]*?<\/button><\/div><(?!div class="ib-(?:row|bar)">)/,
    );
  });

  it("makes Advance the primary button", () => {
    // Act
    const html = consoleHtml(view(), l);

    // Assert
    expect(html).toMatch(
      /class="ib-btn ib-primary"[^>]*data-ib-console="advance"/,
    );
  });

  it("names the characters who could start a bastion, each opening its sheet", () => {
    // Act
    const html = consoleHtml(
      view({ startable: [{ uuid: "Actor.kira", name: "Kira <b>" }] }),
      l,
    );

    // Assert
    expect(html).toContain(`${T}.start`);
    expect(html).toContain('data-ib-sheet="Actor.kira"');
    expect(html).toContain("Kira &lt;b&gt;");
    expect(consoleHtml(view(), l)).not.toContain(`${T}.start`);
  });
});

describe("orders on the Turn Console (PLAN-PLAY-FIXES.md 6)", () => {
  const orders = {
    lines: [
      {
        facilityId: "f1",
        room: "Smithy",
        order: "craft",
        item: "",
        done: 0,
        max: 10,
        open: true,
      },
    ],
    changeOrders: true,
    open: 1,
    locked: 0,
  };

  it("offers Lock orders on the toolbar when something is open", () => {
    expect(consoleHtml(view({ lockAll: true }), l)).toContain(
      'data-ib-console="lock"',
    );
    expect(consoleHtml(view(), l)).not.toContain('data-ib-console="lock"');
  });

  it("shows a row's open count and its orders", () => {
    const html = consoleHtml(view({ rows: [{ ...row(), orders }] }), l);

    expect(html).toContain(`${M}.orderChange.console.open[count=1]`);
    expect(html).toContain('data-ib-orders-lock="Actor.hero"');
    expect(html).toContain('data-ib-order-cancel="f1"');
  });
});
