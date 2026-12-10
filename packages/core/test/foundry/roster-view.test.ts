import { describe, expect, it } from "vitest";
import { ROOM_LIMIT, type RoomSlots } from "../../src/domain/roster.ts";
import type { RosterData, RosterPerson } from "../../src/foundry/roster.ts";
import { rosterHtml } from "../../src/foundry/roster-view.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

/** How a localized text with data looks once escaped into the page. */
const shown = (key: string, data: Readonly<Record<string, string>>): string =>
  l(key, data).replaceAll('"', "&quot;").replaceAll("'", "&#39;");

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
  {
    uuid,
    name,
    img: null,
    role: "hireling",
    status: null,
    own: true,
    defends: true,
    ...over,
  },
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
    armies: [],
    ...over,
  };
}

describe("rosterHtml", () => {
  it("shows each room with its slots and people", () => {
    const html = rosterHtml({ data: data(), refusal: undefined }, l);

    expect(html).toContain('data-ib-room="smithy"');
    // The "?" in the tab's heading row, not alone in a row of its own.
    expect(html).toMatch(
      /^<div class="immersive-bastions-roster ib-panel"><h3 class="ib-card-title">immersive-bastions\.guide\.people\.title <button[^>]*data-ib-guide-link="people"[^>]*>\?<\/button><\/h3>/,
    );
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

  it("lets a row be dragged by its portrait, not the picture on its own", () => {
    const people = new Map([person("A", "Alden", { img: "alden.webp" })]);
    const rooms = [room({ id: "smithy", hirelings: ["A"] })];

    const html = rosterHtml(
      { data: data({ people, rooms }), refusal: undefined },
      l,
    );

    expect(html).toContain(
      '<img class="ib-portrait" src="alden.webp" alt="" draggable="false">',
    );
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

  it("draws at most a room's limit of rows, however many entries it has", () => {
    const many = Array.from({ length: 5000 }, (_v, i) => `X${String(i)}`);
    const rooms = [
      room({
        id: "barrack",
        subtype: "barrack",
        hirelingMax: 0,
        defenders: many,
        defenderMax: 12,
      }),
      room({ id: "smithy", hirelings: many }),
    ];
    const html = rosterHtml(
      { data: data({ rooms, people: new Map() }), refusal: undefined },
      l,
    );

    expect(html.split("<li ").length - 1).toBeLessThanOrEqual(2 * ROOM_LIMIT);
    expect(html).toContain("immersive-bastions.roster.over");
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

  it("offers a hireling with no facility the facilities with a free place, and a drag", () => {
    // Arrange: the Garden has a free place; a creature and a leaving hireling don't move
    const people = new Map([
      ...data().people,
      person("LOOSE", "Edda"),
      person("WOLF", "Wolf", { role: "creature", status: "dead" }),
      person("GOING", "Fenn", { status: "departed" }),
    ]);
    const unplaced = ["LOOSE", "WOLF", "GOING"];

    // Act
    const html = rosterHtml(
      { data: data({ people, unplaced }), refusal: undefined },
      l,
    );

    // Assert
    expect(html).toContain(
      `<select data-ib-place="0" aria-label="immersive-bastions.roster.moveTo"><option value="">immersive-bastions.roster.moveTo</option><option value="garden">Garden</option></select>`,
    );
    expect(html).toContain('draggable="true" data-ib-loose="0"');
    expect(html).not.toContain('data-ib-place="1"');
    expect(html).not.toContain('data-ib-loose="2"');
  });

  it("offers no list or drag to a hireling with no facility when none has a free place", () => {
    const people = new Map([...data().people, person("LOOSE", "Edda")]);
    const rooms = [
      room({ id: "smithy", name: "Smithy", hirelings: ["A", "B"] }),
    ];

    const full = rosterHtml(
      {
        data: data({ people, rooms, unplaced: ["LOOSE"] }),
        refusal: undefined,
      },
      l,
    );
    const away = rosterHtml(
      { data: data({ people, unplaced: ["LOOSE"] }), refusal: "away" },
      l,
    );

    expect(full).not.toContain("data-ib-place");
    expect(full).not.toContain("data-ib-loose");
    expect(away).not.toContain("data-ib-place");
    expect(away).not.toContain("data-ib-loose");
  });

  it("shows each free hireling place as a row with Hire naming its facility", () => {
    // Arrange: the Garden has one free place, the Workshop three
    const rooms = [
      ...data().rooms,
      room({ id: "workshop", name: "Workshop", hirelingMax: 3 }),
    ];

    // Act
    const html = rosterHtml({ data: data({ rooms }), refusal: undefined }, l);

    // Assert
    expect(html.match(/data-ib-hire="garden"/g)).toHaveLength(1);
    expect(html.match(/data-ib-hire="workshop"/g)).toHaveLength(3);
    expect(html).not.toContain('data-ib-hire="smithy"');
    expect(html).toContain("immersive-bastions.roster.free");
    expect(html).toContain(
      `aria-label="${shown("immersive-bastions.roster.hireIn", { room: "Garden" })}"`,
    );
  });

  it("gives the GM one button to hire for every free place of a facility", () => {
    // Arrange: the Garden has one free place, the Workshop three; the Smithy none
    const rooms = [
      ...data().rooms,
      room({ id: "workshop", name: "Workshop", hirelingMax: 3 }),
    ];

    // Act
    const gm = rosterHtml(
      { data: data({ rooms }), refusal: undefined, gm: true },
      l,
    );
    const owner = rosterHtml({ data: data({ rooms }), refusal: undefined }, l);

    // Assert
    expect(gm.match(/data-ib-staff="workshop"/g)).toHaveLength(1);
    expect(gm).toContain('data-ib-staff="garden"');
    expect(gm).not.toContain('data-ib-staff="smithy"');
    expect(gm).toContain(
      `aria-label="${shown("immersive-bastions.roster.hireAllIn", { room: "Workshop" })}"`,
    );
    expect(owner).not.toContain("data-ib-staff");
  });

  it("offers Add an NPC in each free place, and the drag hint once per facility", () => {
    const rooms = [
      ...data().rooms,
      room({ id: "workshop", name: "Workshop", hirelingMax: 3 }),
    ];

    const html = rosterHtml({ data: data({ rooms }), refusal: undefined }, l);
    const away = rosterHtml({ data: data({ rooms }), refusal: "away" }, l);

    expect(html.match(/data-ib-add="workshop"/g)).toHaveLength(3);
    expect(html).toContain(
      `aria-label="${shown("immersive-bastions.roster.add.in", { room: "Garden" })}"`,
    );
    expect(html.match(/immersive-bastions\.roster\.add\.hint/g)).toHaveLength(
      2,
    );
    expect(away).not.toContain("data-ib-add");
    expect(away).not.toContain("immersive-bastions.roster.add.hint");
  });

  it("shows no free place for the War Room, a flooded facility or a user who can't change staff", () => {
    const flood = Array.from({ length: ROOM_LIMIT + 1 }, (_v, i) => `F${i}`);
    const rooms = [
      room({ id: "war", subtype: "warRoom", hirelingMax: 10 }),
      room({ id: "flood", hirelings: flood, hirelingMax: ROOM_LIMIT + 9 }),
    ];

    const locked = rosterHtml({ data: data({ rooms }), refusal: undefined }, l);
    const away = rosterHtml({ data: data(), refusal: "away" }, l);

    expect(locked).not.toContain("data-ib-hire");
    expect(away).not.toContain("data-ib-hire");
  });

  it("draws at most twelve free places, however many slots a facility claims", () => {
    const rooms = [room({ id: "big", hirelingMax: 999 })];

    const html = rosterHtml({ data: data({ rooms }), refusal: undefined }, l);

    expect(html.match(/data-ib-hire="big"/g)).toHaveLength(12);
  });

  it("says so when no room houses staff", () => {
    const html = rosterHtml(
      { data: data({ rooms: [], people: new Map() }), refusal: undefined },
      l,
    );

    expect(html).toContain("immersive-bastions.roster.noRooms");
  });
});

describe("the army row", () => {
  const warRoom = room({
    id: "war",
    name: "War Room",
    subtype: "warRoom",
    hirelings: ["L"],
    hirelingMax: 10,
  });
  const army = {
    roomId: "war",
    name: "Hero's army",
    guards: 200,
    horses: 0,
    upkeepGp: 200,
  };
  const armyData = data({
    rooms: [warRoom],
    people: new Map([person("L", "Lieutenant Alden", { role: "lieutenant" })]),
    armies: [army],
  });

  it("shows the army's headcount and upkeep with a Disband button", () => {
    const html = rosterHtml({ data: armyData, refusal: undefined }, l);

    expect(html).toContain(
      shown("immersive-bastions.roster.army", {
        name: "Hero's army",
        guards: "200",
        horses: "0",
        gold: "200",
      }),
    );
    expect(html).toContain('data-ib-disband="war"');
    expect(html).not.toContain("data-ib-guards");
    // Lieutenants stay in the War Room: nothing to drag
    expect(html).not.toContain('data-ib-entry="war:0"');
  });

  it("gives the GM the headcount to change", () => {
    const html = rosterHtml(
      { data: armyData, refusal: undefined, gm: true },
      l,
    );

    expect(html).toContain('data-ib-guards="war"');
    expect(html).toContain('value="200"');
  });

  it("offers no Disband to a user who can't change staff", () => {
    const html = rosterHtml({ data: armyData, refusal: "forbidden" }, l);

    expect(html).not.toContain("data-ib-disband");
  });
});

describe("the shield on a Menagerie creature", () => {
  const rooms = [
    room({
      id: "menagerie",
      name: "Menagerie",
      subtype: "menagerie",
      hirelingMax: 0,
      defenders: ["WOLF", "BEAR"],
      defenderMax: 16,
    }),
    room({
      id: "barrack",
      name: "Barrack",
      subtype: "barrack",
      hirelingMax: 0,
      defenders: ["BOAR"],
      defenderMax: 12,
    }),
  ];
  const people = new Map([
    person("WOLF", 'Dire "Wolf"', { role: "creature", defends: false }),
    person("BEAR", "Brown Bear", { role: "creature" }),
    person("BOAR", "Boar", { role: "creature", defends: false }),
  ]);
  const shieldData = data({ rooms, people });
  const NOTE = "immersive-bastions.roster.defend.note";

  /** The opening tag of the shield button for a slot, or "". */
  const shield = (html: string, key: string): string =>
    new RegExp(`<button[^>]*data-ib-defend="${key}"[^>]*>`).exec(html)?.[0] ??
    "";

  it("is a toggle with a fixed label naming the creature, pressed while it defends", () => {
    const html = rosterHtml({ data: shieldData, refusal: undefined }, l);

    const wolf = shield(html, "menagerie:defenders:0");
    const bear = shield(html, "menagerie:defenders:1");
    const LABEL = "immersive-bastions.roster.defend.label";
    expect(wolf).toContain('aria-pressed="false"');
    expect(wolf).toContain(
      `aria-label="${shown(LABEL, { name: 'Dire "Wolf"' })}"`,
    );
    expect(bear).toContain('aria-pressed="true"');
    expect(bear).toContain(
      `aria-label="${shown(LABEL, { name: "Brown Bear" })}"`,
    );
    expect(html).toContain("fa-shield-halved");
  });

  it("notes a creature that doesn't defend, only in a Menagerie", () => {
    const html = rosterHtml({ data: shieldData, refusal: undefined }, l);

    expect(html.split(NOTE).length - 1).toBe(1);
    expect(html).not.toContain('data-ib-defend="barrack');
  });

  it("is left out for a user who can't change staff, but the note stays", () => {
    const html = rosterHtml({ data: shieldData, refusal: "away" }, l);

    expect(html).not.toContain("data-ib-defend");
    expect(html).toContain(NOTE);
  });
});
