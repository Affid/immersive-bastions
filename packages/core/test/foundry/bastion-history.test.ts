import { describe, expect, it, vi } from "vitest";
import type { TurnHistory, HistoryRow } from "../../src/domain/turn-history.ts";
import {
  historyHtml,
  historyPart,
  lastTurnHtml,
} from "../../src/foundry/bastion-history.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { TurnDeps } from "../../src/foundry/turn-engine.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const T = "immersive-bastions.bastion.history";
/** Localizes to the key and its data, in characters HTML leaves alone. */
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}[${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(";")}]`
    : key;
const noDate = () => "";

const row = (over: Partial<HistoryRow> = {}): HistoryRow => ({
  turn: 12,
  at: 1000,
  days: 7,
  mode: "orders",
  completed: [{ facilityId: "f1", name: "Smithy", order: "craft" }],
  delivered: [{ name: "Longsword", quantity: 2 }],
  gold: { in: 120, out: 40 },
  ...over,
});

const history = (...rows: HistoryRow[]): TurnHistory => ({ rows });

describe("historyHtml", () => {
  it("says no bastion turn is recorded yet", () => {
    // Act
    const html = historyHtml({ rows: [] }, l, noDate);

    // Assert
    expect(html).toBe(`<p class="ib-muted">${T}.none</p>`);
  });

  it("lists each turn under its heading, newest first, with the Ledger's link", () => {
    // Act
    const html = historyHtml(
      history(row(), row({ turn: 11 })),
      l,
      (at) => `day ${String(at)}`,
    );

    // Assert
    expect(html).toContain('data-ib-show-tab="ledger"');
    expect(html).toContain(`<ol class="ib-turns" aria-label="${T}.list">`);
    expect(html.indexOf("[turn=12]")).toBeLessThan(html.indexOf("[turn=11]"));
    expect(html).toContain(`<h3 class="ib-card-title">${T}.turn[turn=12]`);
    expect(html).toContain('<small class="ib-end ib-muted">day 1000</small>');
  });

  it("shows the mode, days and gold as badges, and what was done", () => {
    // Act
    const html = historyHtml(history(row()), l, noDate);

    // Assert
    expect(html).toContain(`ib-st-working">${T}.mode.orders`);
    expect(html).toContain(`${T}.days[days=7]`);
    expect(html).toContain(`${T}.gained[gold=120]`);
    expect(html).toContain(`${T}.spent[gold=40]`);
    expect(html).toContain(`${T}.completed`);
    expect(html).toContain(
      "<strong>Smithy:</strong> DND5E.FACILITY.Orders.craft.inf",
    );
    expect(html).toContain(`${T}.line[count=2;name=Longsword]`);
    expect(html).not.toContain(`${T}.nothing`);
    expect(html).not.toContain("<time");
  });

  it("leaves out gold that didn't move and says when nothing was done", () => {
    // Act
    const html = historyHtml(
      history(
        row({
          mode: "maintain",
          completed: [],
          delivered: [],
          gold: { in: 0, out: 0 },
        }),
      ),
      l,
      noDate,
    );

    // Assert
    expect(html).toContain(`ib-st-idle">${T}.mode.maintain`);
    expect(html).not.toContain(`${T}.gained`);
    expect(html).not.toContain(`${T}.spent`);
    expect(html).toContain(`<p class="ib-muted">${T}.nothing</p>`);
  });

  it("names the event, or says a held one waits or was decided", () => {
    // Act
    const named = historyHtml(
      history(row({ event: "attack", held: "waits" })),
      l,
      noDate,
    );
    const hidden = historyHtml(history(row({ held: "waits" })), l, noDate);
    const decided = historyHtml(history(row({ held: "decided" })), l, noDate);
    const plain = historyHtml(
      history(row({ event: "all-is-well" })),
      l,
      noDate,
    );

    // Assert
    expect(named).toContain(
      `${T}.event <strong>immersive-bastions.events.names.attack</strong>`,
    );
    expect(named).toContain(`${T}.waits`);
    expect(named).toContain(`${T}.waitsHint`);
    expect(hidden).toContain(`${T}.eventWaits`);
    expect(hidden).not.toContain(`${T}.waitsHint`);
    expect(decided).toContain(`${T}.eventDecided`);
    expect(plain).toContain("immersive-bastions.events.names.all-is-well");
    expect(plain).not.toContain(`${T}.waits`);
  });

  it("says a calendar-mode turn lists only the turn's end", () => {
    // Act
    const html = historyHtml(
      history(row({ days: 0, completed: [], delivered: [] })),
      l,
      noDate,
    );

    // Assert
    expect(html).toContain(`${T}.calendar`);
    expect(html).toContain(`${T}.calendarNote`);
    expect(html).not.toContain(`${T}.days`);
    expect(html).not.toContain(`${T}.nothing`);
  });

  it("lists a calendar turn's days with its end, without the old note", () => {
    // Act
    const empty = historyHtml(
      history(row({ days: 0, withDays: true, completed: [], delivered: [] })),
      l,
      noDate,
    );
    const full = historyHtml(
      history(row({ days: 0, withDays: true })),
      l,
      noDate,
    );

    // Assert
    expect(empty).toContain(`${T}.calendar`);
    expect(empty).not.toContain(`${T}.calendarNote`);
    expect(empty).toContain(`${T}.nothing`);
    expect(full).toContain("<strong>Smithy:</strong>");
    expect(full).not.toContain(`${T}.nothing`);
  });

  it("puts this bastion turn so far first, with what its days did", () => {
    // Act
    const html = historyHtml(
      {
        rows: [row()],
        soFar: {
          completed: [{ facilityId: "g1", name: "Garden", order: "harvest" }],
          delivered: [{ name: "Rations", quantity: 100 }],
          gold: { in: 60, out: 0 },
        },
      },
      l,
      noDate,
    );

    // Assert
    const soFar = html.slice(0, html.indexOf("[turn=12]"));
    expect(soFar).toContain(`<h3 class="ib-card-title">${T}.soFar</h3>`);
    expect(soFar).toContain(
      `<span class="ib-badge ib-st-working">${T}.daysPassing</span>`,
    );
    expect(soFar).toContain(`<span class="ib-chip">${T}.calendar</span>`);
    expect(soFar).toContain(`${T}.gained[gold=60]`);
    expect(soFar).not.toContain(`${T}.spent`);
    expect(soFar).toContain("<strong>Garden:</strong>");
    expect(soFar).toContain(`${T}.line[count=100;name=Rations]`);
    expect(soFar).toContain(`<p class="ib-muted">${T}.soFarNote</p>`);
  });

  it("shows the days so far before the first recorded turn", () => {
    // Act
    const html = historyHtml(
      {
        rows: [],
        soFar: {
          completed: [{ facilityId: "g1", name: "Garden", order: "harvest" }],
          delivered: [],
          gold: { in: 0, out: 0 },
        },
      },
      l,
      noDate,
    );

    // Assert
    expect(html).toContain(`${T}.soFar`);
    expect(html).toContain(`<p class="ib-muted">${T}.none</p>`);
    expect(html).not.toContain(`${T}.before`);
  });

  it("tells the GM whether the newest turn can be undone", () => {
    // Act
    const can = historyHtml(history(row({ undo: "can" })), l, noDate);
    const cannot = historyHtml(history(row({ undo: "late" })), l, noDate);

    // Assert
    expect(can).toContain(`${T}.undo`);
    expect(cannot).toContain(
      `${T}.noUndo[reason=immersive-bastions.revert.noUndo.late]`,
    );
  });

  it("says which turns aren't listed", () => {
    // Act
    const html = historyHtml({ rows: [row()], before: 12 }, l, noDate);

    // Assert
    expect(html).toContain(`${T}.before[turn=12]`);
  });

  it("escapes the names it shows", () => {
    // Act
    const html = historyHtml(
      history(
        row({
          completed: [
            { facilityId: "f1", name: "<b>Forge</b>", order: "craft" },
          ],
          delivered: [{ name: "<i>Rope</i>", quantity: 1 }],
        }),
      ),
      l,
      () => "<u>date</u>",
    );

    // Assert
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<i>Rope");
    expect(html).not.toContain("<u>");
    expect(html).toContain("&lt;b&gt;Forge&lt;/b&gt;");
  });
});

describe("lastTurnHtml", () => {
  it("sums up the newest turn, with a button that opens History", () => {
    // Act
    const html = lastTurnHtml(
      history(
        row({
          event: "attack",
          delivered: [
            { name: "Longsword", quantity: 2 },
            { name: "Rope", quantity: 1 },
          ],
        }),
        row({ turn: 11 }),
      ),
      l,
    );

    // Assert
    expect(html).toContain(`${T}.last[turn=12;summary=`);
    expect(html).toContain(`${T}.lastMode.orders`);
    expect(html).toContain(`${T}.lastCompleted[count=1]`);
    expect(html).toContain(`${T}.lastDelivered[count=3]`);
    expect(html).toContain("immersive-bastions.events.names.attack");
    expect(html).toContain('data-ib-show-tab="history"');
    expect(html).toContain("immersive-bastions.bastion.tabs.history");
  });

  it("leaves out what the turn didn't do, and names no held event to players", () => {
    // Act
    const html = lastTurnHtml(
      history(
        row({ mode: "maintain", completed: [], delivered: [], held: "waits" }),
      ),
      l,
    );

    // Assert
    expect(html).toContain(`${T}.lastMode.maintain`);
    expect(html).not.toContain(`${T}.lastCompleted`);
    expect(html).not.toContain(`${T}.lastDelivered`);
    expect(html).toContain(`${T}.lastWaits`);
    expect(lastTurnHtml(history(row({ held: "decided" })), l)).toContain(
      `${T}.lastDecided`,
    );
  });

  it("shows nothing before the first recorded turn", () => {
    expect(lastTurnHtml({ rows: [] }, l)).toBe("");
  });
});

async function setup(isGM: boolean) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world, "smithy", {});
  const bastion = await ensureStorage(world, character);
  const deps: TurnDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    askGm: vi.fn(() => Promise.resolve({ ok: true as const, value: "" })),
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => isGM,
    canManage: () => true,
    canUserManage: () => true,
    recipients: () => [],
  };
  return { world, character, bastion, deps };
}

const logged = {
  "12": {
    turn: 12,
    at: 1000,
    days: 7,
    mode: "orders",
    event: "attack",
    held: true,
    completed: [],
    delivered: [],
    gold: { in: 0, out: 0 },
    undo: { turn: 12 },
  },
};

describe("historyPart", () => {
  it("reads the log and the open choices, hiding the held event from players", async () => {
    // Arrange
    const { character, bastion, deps } = await setup(false);
    await bastion.setFlag("immersive-bastions", "turnLog", logged);
    await bastion.setFlag("immersive-bastions", "eventChoices", {
      c1: { id: "c1", kind: "held", event: "attack", turn: 11 },
    });

    // Act
    const html = historyPart.html(character, deps, l);

    // Assert
    expect(html).toContain(`${T}.eventWaits`);
    expect(html).not.toContain("events.names.attack");
    expect(html).not.toContain(`${T}.undo`);
  });

  it("shows the GM the event and the undo note, with the date", async () => {
    // Arrange
    const { character, bastion, deps } = await setup(true);
    await bastion.setFlag("immersive-bastions", "turnLog", logged);

    // Act
    const html = historyPart.html(
      character,
      { ...deps, formatDate: () => "14 Mirtul" },
      l,
    );

    // Assert
    expect(html).toContain("events.names.attack");
    expect(html).not.toContain(`${T}.waits`);
    expect(html).toContain(`${T}.undo`);
    expect(html).toContain("14 Mirtul");
  });

  it("shows this bastion turn so far from the days' record", async () => {
    // Arrange
    const { character, bastion, deps } = await setup(false);
    await bastion.setFlag("immersive-bastions", "turnDays", {
      completed: [{ facilityId: "g1", name: "Garden", order: "harvest" }],
      delivered: [],
      gold: { in: 0, out: 0 },
    });

    // Act
    const html = historyPart.html(character, deps, l);

    // Assert
    expect(html).toContain(`${T}.soFar`);
    expect(html).toContain(`${T}.none`);
  });

  it("says the bastion isn't ready when there is none", () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "smithy", {});

    // Act
    const html = historyPart.html(
      character,
      { port: world.port, isGM: () => true } as unknown as TurnDeps,
      l,
    );

    // Assert
    expect(html).toContain("immersive-bastions.bastion.notReady");
  });
});
