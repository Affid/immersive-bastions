import { describe, expect, it } from "vitest";
import type { RoomSlots } from "../../src/domain/roster.ts";
import type { RosterData, RosterPerson } from "../../src/foundry/roster.ts";
import { rosterHtml } from "../../src/foundry/roster-view.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

/** How a localized text with data looks once escaped into the page. */
const shown = (key: string, data: Readonly<Record<string, string>>): string =>
  l(key, data).replaceAll('"', "&quot;");

const room = (over: Partial<RoomSlots> & { id: string }): RoomSlots => ({
  name: over.id,
  subtype: "smithy",
  hirelings: [],
  hirelingMax: 2,
  defenders: [],
  defenderMax: 0,
  ...over,
});

const person = (
  uuid: string,
  name: string,
  over: Partial<RosterPerson> = {},
): [string, RosterPerson] => [
  uuid,
  { uuid, name, img: null, role: "hireling", status: null, own: true, ...over },
];

function data(over: Partial<RosterData> = {}): RosterData {
  return {
    rooms: [
      room({ id: "smithy", name: "Smithy", hirelings: ["A", "B"] }),
      room({ id: "garden", name: "Garden", hirelings: ["C"] }),
      room({
        id: "library",
        name: "Library",
        hirelings: ["D"],
        hirelingMax: 1,
      }),
    ],
    people: new Map([
      person("A", "Alden"),
      person("B", "Brina"),
      person("C", "Corvin"),
      person("D", "Dagny"),
    ]),
    unplaced: [],
    ...over,
  };
}

describe("rosterHtml", () => {
  it("shows each room with its slots and people", () => {
    const html = rosterHtml({ data: data(), refusal: undefined }, l);

    expect(html).toContain('data-ib-room="smithy"');
    expect(html).toContain(
      shown("immersive-bastions.roster.hirelings", { count: "2", max: "2" }),
    );
    expect(html).toContain("Alden");
    expect(html).toContain("immersive-bastions.roster.role.hireling");
  });

  it("offers moves to rooms with space and swaps with full rooms", () => {
    const html = rosterHtml({ data: data(), refusal: undefined }, l);

    // Alden (Smithy, index 0) can go to the Garden or swap with Dagny.
    expect(html).toContain('data-ib-move="smithy:0"');
    expect(html).toContain('<option value="move:garden">Garden</option>');
    expect(html).toContain(
      `<option value="swap:library:0">${shown("immersive-bastions.roster.swapOption", { name: "Dagny", room: "Library" })}</option>`,
    );
    expect(html).toContain('data-ib-dismiss="smithy:hirelings:0"');
    expect(html).toContain('draggable="true"');
  });

  it("is read-only, with the reason, for a user who can't move staff", () => {
    const html = rosterHtml({ data: data(), refusal: "away" }, l);

    expect(html).toContain("immersive-bastions.roster.refusal.away");
    expect(html).not.toContain("data-ib-move");
    expect(html).not.toContain("data-ib-dismiss");
    expect(html).not.toContain('draggable="true"');
  });

  it("escapes every name and image path", () => {
    const people = new Map([
      person("A", "<b>Alden</b>", { img: 'x" onerror="alert(1)' }),
      person("B", "Brina"),
      person("C", "Corvin"),
      person("D", "Dagny"),
    ]);
    const rooms = [
      room({ id: "smithy", name: "<i>Smithy</i>", hirelings: ["A", "B"] }),
    ];
    const html = rosterHtml(
      { data: data({ people, rooms }), refusal: undefined },
      l,
    );

    expect(html).not.toContain("<b>Alden</b>");
    expect(html).not.toContain("<i>Smithy</i>");
    expect(html).toContain("&lt;b&gt;Alden&lt;/b&gt;");
    expect(html).toContain('src="x&quot; onerror=&quot;alert(1)"');
  });

  it("groups the shared defender's entries and lists creatures one by one", () => {
    const rooms = [
      room({
        id: "barrack",
        name: "Barrack",
        subtype: "barrack",
        hirelingMax: 0,
        defenders: ["DEF", "DEF", "DEF"],
        defenderMax: 12,
      }),
      room({
        id: "menagerie",
        name: "Menagerie",
        subtype: "menagerie",
        hirelingMax: 0,
        defenders: ["BEAR", "WOLF"],
        defenderMax: 16,
      }),
    ];
    const people = new Map([
      person("DEF", "Bastion Defender", { role: "defender" }),
      person("BEAR", "Brown Bear", { role: "creature" }),
      person("WOLF", "Dire Wolf", { role: "creature" }),
    ]);
    const html = rosterHtml(
      { data: data({ rooms, people }), refusal: undefined },
      l,
    );

    expect(html).toContain(
      shown("immersive-bastions.roster.count", {
        name: "Bastion Defender",
        count: "3",
      }),
    );
    expect(html).toContain('data-ib-dismiss="barrack:defenders:2"');
    expect(html).toContain('data-ib-dismiss="menagerie:defenders:0"');
    expect(html).toContain('data-ib-dismiss="menagerie:defenders:1"');
    expect(html).toContain(
      shown("immersive-bastions.roster.defenders", { count: "3", max: "12" }),
    );
  });

  it("marks a room with more staff than slots", () => {
    const rooms = [room({ id: "smithy", hirelings: ["A", "B", "C"] })];
    const html = rosterHtml({ data: data({ rooms }), refusal: undefined }, l);

    expect(html).toContain("immersive-bastions.roster.over");
  });

  it("lists staff without a room, with their status and a dismiss button", () => {
    const people = new Map([
      ...data().people,
      person("LOST", "Wolf", { role: "creature", status: "dead" }),
    ]);
    const html = rosterHtml(
      { data: data({ people, unplaced: ["LOST"] }), refusal: undefined },
      l,
    );

    expect(html).toContain("immersive-bastions.roster.unplaced");
    expect(html).toContain("immersive-bastions.roster.status.dead");
    expect(html).toContain('data-ib-unplaced="0"');
  });

  it("says so when no room houses staff", () => {
    const html = rosterHtml(
      { data: data({ rooms: [], people: new Map() }), refusal: undefined },
      l,
    );

    expect(html).toContain("immersive-bastions.roster.noRooms");
  });
});
