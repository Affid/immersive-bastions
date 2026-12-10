import { describe, expect, it, vi } from "vitest";
import type { LedgerEntry } from "../../src/domain/ledger.ts";
import {
  ledgerHtml,
  ledgerPart,
  type LedgerRow,
} from "../../src/foundry/bastion-ledger.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { TurnDeps } from "../../src/foundry/turn-engine.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const T = "immersive-bastions.bastion.ledger";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

const entry = (over: Partial<LedgerEntry>): LedgerEntry => ({
  id: "e1",
  facilityId: "f1",
  source: "order",
  order: "craft",
  amountGp: 15,
  status: "awaiting",
  createdAt: 10,
  ...over,
});

const row = (over: Partial<LedgerEntry>, room = "Forge"): LedgerRow => ({
  entry: entry(over),
  room,
});

describe("ledgerHtml", () => {
  it("lists entries in a table with the room, what, gold and status", () => {
    const html = ledgerHtml([row({})], { canManage: true, isGM: false }, l);

    expect(html).toContain('<div class="ib-scroll"><table class="ib-table">');
    expect(html).toMatch(/<\/table><\/div>$/);
    expect(html).toContain('data-ib-guide-link="money"');
    expect(html).toContain('<th scope="col">');
    expect(html).toContain("Forge");
    expect(html).toContain(`${T}.status.awaiting`);
    expect(html).toContain("15");
  });

  it("offers Pay to whoever manages the bastion, Forfeit only for locked results", () => {
    const html = ledgerHtml(
      [row({ id: "a" }), row({ id: "b", status: "locked" })],
      { canManage: true, isGM: false },
      l,
    );

    expect(html).toContain('data-ib-ledger-how="pay" data-ib-ledger-entry="a"');
    expect(html).toMatch(
      /<td><div class="ib-row"><button [^]*?<\/div><\/td><\/tr>/,
    );
    expect(html).not.toContain('<td class="ib-row">');
    expect(html).toContain(
      'data-ib-ledger-how="forfeit" data-ib-ledger-entry="b"',
    );
    expect(html).not.toContain(
      'data-ib-ledger-how="forfeit" data-ib-ledger-entry="a"',
    );
    expect(html).not.toContain("waive");
  });

  it("offers Waive to the GM, and Disband for unpaid upkeep", () => {
    const html = ledgerHtml(
      [
        {
          entry: {
            id: "u",
            facilityId: "f1",
            source: "upkeep",
            amountGp: 15,
            status: "awaiting",
            createdAt: 10,
          },
          room: "",
        },
      ],
      { canManage: true, isGM: true },
      l,
    );

    expect(html).toContain(
      'data-ib-ledger-how="waive" data-ib-ledger-entry="u"',
    );
    expect(html).toContain(
      'data-ib-ledger-how="disband" data-ib-ledger-entry="u"',
    );
    expect(html).toContain(`${T}.source.upkeep`);
  });

  it("names a paid service as a service, with nothing to settle", () => {
    const service: LedgerRow = {
      entry: {
        id: "s1",
        facilityId: "c1",
        source: "service",
        amountGp: 150,
        status: "paid",
        createdAt: 10,
        resolvedAt: 11,
      },
      room: "Circle",
    };

    const html = ledgerHtml([service], { canManage: true, isGM: true }, l);

    expect(html).toContain(`<td>${T}.source.service</td>`);
    expect(html).toContain("<td>150</td>");
    expect(html).toContain(`${T}.status.paid`);
    expect(html).not.toContain("data-ib-ledger-how");
  });

  it("offers nothing on settled entries, nor to others", () => {
    const settled = ledgerHtml(
      [row({ status: "paid" })],
      { canManage: true, isGM: true },
      l,
    );
    const other = ledgerHtml([row({})], { canManage: false, isGM: false }, l);

    expect(settled).not.toContain("data-ib-ledger-how");
    expect(other).not.toContain("data-ib-ledger-how");
  });

  it("shows a cancelled entry as Cancelled, with nothing to settle", () => {
    const html = ledgerHtml(
      [row({ status: "cancelled" })],
      { canManage: true, isGM: true },
      l,
    );

    expect(html).toContain(`ib-ledger-cancelled`);
    expect(html).toContain(`${T}.status.cancelled`);
    expect(html).not.toContain("data-ib-ledger-how");
  });

  it("labels each button with its room for screen readers", () => {
    const html = ledgerHtml([row({})], { canManage: true, isGM: false }, l);

    expect(html).toContain(`aria-label="${T}.buttonFor`);
    expect(html).toContain("Forge");
  });

  it("escapes names, and says when there's nothing", () => {
    expect(
      ledgerHtml([row({}, "<b>")], { canManage: false, isGM: false }, l),
    ).toContain("&lt;b&gt;");
    expect(ledgerHtml([], { canManage: true, isGM: false }, l)).toContain(
      `${T}.none`,
    );
  });
});

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  const ledger = Object.fromEntries(
    [
      entry({
        id: "old",
        status: "paid",
        createdAt: 1,
        facilityId: facility.id,
      }),
      entry({ id: "open", createdAt: 5, facilityId: facility.id }),
      entry({
        id: "new",
        status: "waived",
        createdAt: 9,
        facilityId: facility.id,
      }),
    ].map((e) => [e.id, e]),
  );
  await bastion.setFlag("immersive-bastions", "ledger", ledger);
  const deps: TurnDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    askGm: vi.fn(() =>
      Promise.resolve({ ok: true as const, value: "settled" }),
    ),
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => false,
    canManage: () => true,
    canUserManage: () => true,
    recipients: () => [],
  };
  return { world, character, deps };
}

describe("ledgerPart", () => {
  it("lists open entries first, then settled ones newest first", async () => {
    const { character, deps } = await setup();

    const html = ledgerPart.html(character, deps, l);

    const order = ["open", "new", "old"].map((id) =>
      html.indexOf(`data-ib-ledger-row="${id}"`),
    );
    expect(order[0]).toBeLessThan(order[1] ?? 0);
    expect(order[1]).toBeLessThan(order[2] ?? 0);
    expect(html).toContain("Smithy");
  });

  it("asks the GM's client to settle an entry and tells the outcome", async () => {
    // Arrange
    const { world, character, deps } = await setup();
    const handlers: ((event: object) => void)[] = [];
    const panel = {
      addEventListener: (_e: string, fn: (event: object) => void) =>
        handlers.push(fn),
    };
    const app = { render: vi.fn() };
    ledgerPart.wire(panel as unknown as Element, app, character, deps);
    const button = {
      dataset: { ibLedgerHow: "pay", ibLedgerEntry: "open" },
      disabled: false,
    };

    // Act
    for (const fn of handlers) fn({ target: { closest: () => button } });
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Assert
    expect(deps.askGm).toHaveBeenCalledWith("settleEntry", {
      characterUuid: character.uuid,
      entryId: "open",
      how: "pay",
    });
    expect(world.notices.at(-1)?.level).toBe("info");
    expect(app.render).toHaveBeenCalled();
  });

  it("reports a redraw that fails after settling", async () => {
    const { character, deps } = await setup();
    const handlers: ((event: object) => void)[] = [];
    ledgerPart.wire(
      {
        addEventListener: (_e: string, fn: (event: object) => void) =>
          handlers.push(fn),
      } as unknown as Element,
      { render: () => Promise.reject(new Error("no")) },
      character,
      deps,
    );
    const button = {
      dataset: { ibLedgerHow: "pay", ibLedgerEntry: "open" },
      disabled: false,
    };

    for (const fn of handlers) fn({ target: { closest: () => button } });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(deps.onError).toHaveBeenCalledTimes(1);
  });

  it("ignores clicks elsewhere, and says when the bastion isn't set up", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const { deps } = await setup();
    const handlers: ((event: object) => void)[] = [];
    ledgerPart.wire(
      {
        addEventListener: (_e: string, fn: (event: object) => void) =>
          handlers.push(fn),
      } as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    for (const fn of handlers) fn({ target: { closest: () => null } });

    expect(deps.askGm).not.toHaveBeenCalled();
    expect(
      ledgerPart.html(character, { ...deps, port: world.port }, l),
    ).toContain("immersive-bastions.bastion.notReady");
  });
});
