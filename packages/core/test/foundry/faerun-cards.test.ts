import { describe, expect, it, vi } from "vitest";
import {
  NECROPOLIS,
  NOBLE_RESIDENCE,
  ZHENTARIM_STATION,
} from "../../src/domain/faerun-rooms.ts";
import { roomsPart, type RoomsDeps } from "../../src/foundry/bastion-rooms.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
} from "../fakes.ts";

/**
 * The Heroes of Faerûn rooms' cards on the Facilities tab
 * (docs/PLAN-FAERUN-ROOMS.md 4.4): the noble's question while the
 * Recruit runs, the Necropolis's undead coming back, the rest lines.
 */
const M = "immersive-bastions";
const R = `${M}.bastion.rooms`;
const ROOM = "facultyRoom00001";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

/** The text as the card escapes it. */
const shown = (key: string, data: Readonly<Record<string, string>>): string =>
  l(key, data).replaceAll('"', "&quot;");

async function setup() {
  const world = fakeWorld();
  const { character } = characterWithFacility(world, "smithy");
  const bastion = await ensureStorage(world, character);
  const deps: RoomsDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => false,
    canManage: () => true,
    canUserManage: () => true,
    recipients: () => [],
    categoryOf: () => undefined,
    boundRegions: () => [],
    confirm: vi.fn(() => Promise.resolve(true)),
    browseItem: vi.fn(() => Promise.resolve(null)),
    wizardList: vi.fn(() => Promise.resolve(undefined)),
  };
  return { world, character, bastion, deps };
}

/** A book room made by hand, with its identifier. */
function bookRoom(
  character: FakeActor,
  identifier: string,
  progress = { value: 0, max: null as number | null, order: "" },
) {
  return character.addItem({
    _id: ROOM,
    name: "Room",
    type: "facility",
    system: {
      identifier,
      type: { value: "special", subtype: "" },
      progress: { ...progress, paid: false },
      craft: { item: null, quantity: 1 },
      defenders: { value: [], max: 8 },
      disabled: false,
    },
  });
}

const RECORD = {
  entryId: null,
  order: "recruit",
  craftItem: null,
  quantity: 1,
  buildingSize: null,
  size: "",
  trade: null,
  days: 14,
  costGp: 0,
  recruit: null,
  issuedAt: 1,
  by: "player1",
};

describe("the Noble Residence's card", () => {
  it("shows the news asked while its Recruit runs, as recorded, else the room's own", async () => {
    // Arrange
    const ctx = await setup();
    const room = bookRoom(ctx.character, NOBLE_RESIDENCE, {
      value: 0,
      max: 14,
      order: "recruit",
    });
    await room.setFlag(M, "researchNote", {
      kind: "news",
      who: "Own",
      place: "Neverwinter",
    });

    // Act
    const before = roomsPart.html(ctx.character, ctx.deps, l);
    await ctx.bastion.setFlag(M, `orderRecords.${ROOM}`, {
      ...RECORD,
      note: { kind: "news", who: "Zara", place: "Waterdeep" },
    });
    const after = roomsPart.html(ctx.character, ctx.deps, l);

    // Assert
    expect(before).toContain(
      `<p class="ib-note">${shown(`${R}.research.news`, { who: "Own", place: "Neverwinter" })}</p>`,
    );
    expect(after).toContain(
      shown(`${R}.research.news`, { who: "Zara", place: "Waterdeep" }),
    );
    expect(after).not.toContain("Own");
  });

  it("shows no news while the Recruit isn't running", async () => {
    // Arrange
    const ctx = await setup();
    const room = bookRoom(ctx.character, NOBLE_RESIDENCE);
    await room.setFlag(M, "researchNote", {
      kind: "news",
      who: "Own",
      place: "Neverwinter",
    });

    // Act
    const html = roomsPart.html(ctx.character, ctx.deps, l);

    // Assert
    expect(html).not.toContain(`${R}.research.news`);
  });

  it("names the long rest's Heroic Inspiration, as the Travel Station names its pace", async () => {
    // Arrange
    const residence = await setup();
    const station = await setup();
    bookRoom(residence.character, NOBLE_RESIDENCE);
    bookRoom(station.character, ZHENTARIM_STATION);

    // Act
    const a = roomsPart.html(residence.character, residence.deps, l);
    const b = roomsPart.html(station.character, station.deps, l);

    // Assert
    expect(a).toContain(`${M}.rests.room.lords-alliance-noble-residence`);
    expect(b).toContain(`${M}.rests.room.zhentarim-travel-station`);
  });
});

describe("the Necropolis's card", () => {
  it("counts the undead coming back and the soonest's days", async () => {
    // Arrange
    const ctx = await setup();
    bookRoom(ctx.character, NECROPOLIS);
    await ctx.bastion.setFlag(M, "undeadReturns", { [ROOM]: [14, 7, 9] });

    // Act
    const html = roomsPart.html(ctx.character, ctx.deps, l);

    // Assert
    expect(html).toContain(
      `<p class="ib-note">${shown(`${R}.returns.first`, { count: "3", days: "7" })}</p>`,
    );
  });

  it("says plainly when all come back the same day", async () => {
    // Arrange
    const ctx = await setup();
    bookRoom(ctx.character, NECROPOLIS);
    await ctx.bastion.setFlag(M, "undeadReturns", { [ROOM]: [14, 14] });

    // Act
    const html = roomsPart.html(ctx.character, ctx.deps, l);

    // Assert
    expect(html).toContain(
      shown(`${R}.returns.same`, { count: "2", days: "14" }),
    );
  });

  it("shows nothing with none due, or for another room's", async () => {
    // Arrange
    const ctx = await setup();
    bookRoom(ctx.character, NECROPOLIS);
    await ctx.bastion.setFlag(M, "undeadReturns", {
      otherRoom0000001: [3],
      [ROOM]: ["soon"],
    });

    // Act
    const html = roomsPart.html(ctx.character, ctx.deps, l);

    // Assert
    expect(html).not.toContain(`${R}.returns`);
  });
});
