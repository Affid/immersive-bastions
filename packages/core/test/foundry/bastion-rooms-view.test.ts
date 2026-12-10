import { describe, expect, it } from "vitest";
import {
  roomsHtml,
  type RoomCard,
} from "../../src/foundry/bastion-rooms-view.ts";

const T = "immersive-bastions.bastion.rooms";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;
const esc = (text: string): string => text.replaceAll('"', "&quot;");

const forge: RoomCard = {
  id: "f1",
  name: "Forge <b>",
  status: "working",
  order: "craft",
  outcome: "makes a sword",
  progress: { value: 3, max: 7 },
  daysLeft: 4,
  hirelings: { count: 1, max: 2 },
  defenders: { count: 0, max: 0 },
  orders: [{ activityId: "a1", order: "craft" }],
  regions: [{ uuid: "Scene.s.Region.r", scene: "Keep <i>" }],
  storage: true,
};

describe("roomsHtml", () => {
  it("says where the facility is on the map, and offers the GM to draw it", () => {
    // Act
    const html = roomsHtml(
      [{ ...forge, map: "On the map: Keep", draw: true }],
      { canManage: true, isGM: true },
      l,
    );

    // Assert
    expect(html).toContain('<p class="ib-muted">On the map: Keep</p>');
    expect(html).toContain(
      `<button type="button" class="ib-btn ib-small" data-ib-room-draw="f1" aria-label="${esc(`immersive-bastions.draw.drawOneOf{"room":"Forge &lt;b&gt;"}`)}">immersive-bastions.draw.drawOne</button>`,
    );
    expect(html.indexOf("On the map")).toBeLessThan(
      html.indexOf("data-ib-room-presets"),
    );
  });

  it("ends the card with one footer: the orders, then the smaller extras, Delete last", () => {
    // Act
    const html = roomsHtml(
      [
        {
          ...forge,
          map: "On the map: Keep",
          draw: true,
          spell: "ask",
          visitDays: 3,
        },
      ],
      { canManage: true, isGM: true },
      l,
    );

    // Assert
    expect(html.match(/<footer/g)).toHaveLength(1);
    const footer = /<footer class="ib-row">(.*?)<\/footer>/.exec(html)?.[1];
    const buttons = [...(footer ?? "").matchAll(/data-ib-room-([a-z]+)=/g)];
    expect(buttons.map((m) => m[1])).toEqual([
      "order",
      "storage",
      "spell",
      "presets",
      "draw",
      "delete",
    ]);
    expect(footer).toContain('class="ib-btn ib-primary" data-ib-room-order');
    expect(footer?.match(/class="ib-btn ib-small"/g)).toHaveLength(4);
    expect(footer).toContain(
      'class="ib-btn ib-icon ib-end" data-ib-room-delete',
    );
    // The map line sits above the footer, and the footer ends the card.
    expect(html.indexOf("On the map")).toBeLessThan(html.indexOf("<footer"));
    expect(html).toMatch(/<\/footer><\/div><\/li>/);
  });

  it("offers drawing on the map to the GM only", () => {
    const html = roomsHtml(
      [{ ...forge, draw: true }],
      { canManage: true, isGM: false },
      l,
    );

    expect(html).not.toContain("data-ib-room-draw");
  });

  it("draws the facility's picture and size, its staff as slots, its orders first", () => {
    // Act
    const html = roomsHtml(
      [{ ...forge, img: "forge.webp", size: "roomy" }],
      { canManage: true, isGM: false },
      l,
    );

    // Assert
    expect(html).toContain('<img class="ib-fart-img" src="forge.webp" alt="">');
    expect(html).toContain("DND5E.FACILITY.Sizes.roomy");
    expect(html.match(/class="ib-slot"/g)).toHaveLength(1);
    expect(html.match(/class="ib-slot ib-empty"/g)).toHaveLength(1);
    expect(html).toContain('class="ib-btn ib-primary" data-ib-room-order');
    expect(html.indexOf("data-ib-room-order")).toBeLessThan(
      html.indexOf("data-ib-room-storage"),
    );
  });

  it("says what the facility is for, under its state", () => {
    const html = roomsHtml(
      [{ ...forge, about: "immersive-bastions.guide.about.smithy" }],
      { canManage: true, isGM: false },
      l,
    );

    expect(html).toContain(
      '<p class="ib-muted">immersive-bastions.guide.about.smithy</p>',
    );
    expect(html.indexOf("guide.about.smithy")).toBeGreaterThan(
      html.indexOf("ib-badge"),
    );
  });

  it("names each card with a button that opens the facility's sheet", () => {
    const html = roomsHtml([forge], { canManage: false, isGM: false }, l);

    expect(html).toContain('data-ib-room-sheet="f1"');
    expect(html).toContain(esc(`${T}.sheetOf{"room":"Forge &lt;b&gt;"}`));
    expect(html).toMatch(/data-ib-room-sheet="f1"[^>]*>Forge &lt;b&gt;</);
  });

  it("offers Delete only to those who manage the bastion, naming the facility", () => {
    const owner = roomsHtml([forge], { canManage: true, isGM: false }, l);
    const other = roomsHtml([forge], { canManage: false, isGM: false }, l);

    expect(owner).toContain('data-ib-room-delete="f1"');
    expect(owner).toContain(esc(`${T}.deleteOf{"room":"Forge &lt;b&gt;"}`));
    expect(other).not.toContain("data-ib-room-delete");
  });

  it("draws Delete as Foundry's trash icon, named and tipped with the facility as text", () => {
    // Act
    const html = roomsHtml([forge], { canManage: true, isGM: false }, l);

    // Assert
    const name = esc(`${T}.deleteOf{"room":"Forge &lt;b&gt;"}`);
    expect(html).toContain(
      `<button type="button" class="ib-btn ib-icon ib-end" data-ib-room-delete="f1" aria-label="${name}" data-tooltip-text="${name}"><i class="fa-solid fa-trash" inert></i></button>`,
    );
  });

  it("tells an idle room, a held one and one waiting for payment apart", () => {
    const html = roomsHtml(
      [
        { ...forge, id: "i", status: "idle", order: "", progress: null },
        { ...forge, id: "h", status: "awaiting", held: true },
        { ...forge, id: "a", status: "awaiting" },
      ],
      { canManage: true, isGM: false },
      l,
    );

    expect(html).toContain(`${T}.noOrder`);
    expect(html).toContain("ib-st-held");
    expect(html).toContain("ib-st-awaiting");
  });

  it("shows each room's state as a badge with its order, and what the next turn does", () => {
    const html = roomsHtml([forge], { canManage: true, isGM: false }, l);

    expect(html).toContain("Forge &lt;b&gt;");
    expect(html).toContain('class="ib-badge ib-st-working"');
    expect(html).toContain("immersive-bastions.sheet.status.working");
    expect(html).toContain(
      esc(
        `immersive-bastions.rooms.status.working{"order":"DND5E.FACILITY.Orders.craft.present","days":"4"}`,
      ),
    );
    expect(html).toContain("makes a sword");
  });

  it("draws progress as a labelled progress bar", () => {
    const html = roomsHtml([forge], { canManage: true, isGM: false }, l);

    expect(html).toContain(
      'role="progressbar" aria-valuemin="0" aria-valuemax="7" aria-valuenow="3"',
    );
    expect(html).toContain('style="width: 43%"');
  });

  it("offers storage and the room's orders to whoever manages it, presets to the GM", () => {
    const owner = roomsHtml([forge], { canManage: true, isGM: false }, l);
    const gm = roomsHtml([forge], { canManage: true, isGM: true }, l);
    const other = roomsHtml([forge], { canManage: false, isGM: false }, l);

    expect(owner).toContain('data-ib-room-storage="f1"');
    expect(owner).toContain('data-ib-room-order="f1:a1"');
    expect(owner).not.toContain("data-ib-room-presets");
    expect(gm).toContain('data-ib-room-presets="Scene.s.Region.r"');
    expect(gm).toContain("Keep &lt;i&gt;");
    expect(other).not.toContain("data-ib-room-order");
  });

  it("counts the staff, and leaves out what the room hasn't got", () => {
    const html = roomsHtml(
      [
        {
          ...forge,
          progress: null,
          storage: false,
          orders: [],
          regions: [],
          defenders: { count: 3, max: 0 },
        },
      ],
      { canManage: true, isGM: true },
      l,
    );

    expect(html).toContain(esc(`${T}.hirelings{"count":"1","max":"2"}`));
    expect(html).toContain(esc(`${T}.defenders{"count":"3","max":"0"}`));
    expect(html).not.toContain("progressbar");
    expect(html).not.toContain("data-ib-room-storage");
  });

  it("shows the defenders of their places as slots, even with none yet", () => {
    const html = roomsHtml(
      [
        {
          ...forge,
          hirelings: { count: 0, max: 0 },
          defenders: { count: 0, max: 12 },
        },
      ],
      { canManage: true, isGM: false },
      l,
    );

    expect(html).toContain(esc(`${T}.defenders{"count":"0","max":"12"}`));
    expect(html.match(/class="ib-slot ib-empty"/g)).toHaveLength(12);
    expect(html).not.toContain(`${T}.hirelings`);
  });

  it("shows the facility's trade, escaped, after what the turn's end does", () => {
    const html = roomsHtml(
      [{ ...forge, trade: ["Goods worth 120 of 500 gp", "<b>Buying</b>"] }],
      { canManage: true, isGM: false },
      l,
    );

    expect(html).toContain("<p>Goods worth 120 of 500 gp</p>");
    expect(html).toContain("<p>&lt;b&gt;Buying&lt;/b&gt;</p>");
    expect(html.indexOf("Goods worth")).toBeGreaterThan(
      html.indexOf("makes a sword"),
    );
    expect(roomsHtml([forge], { canManage: true, isGM: false }, l)).not.toMatch(
      /Goods worth/,
    );
  });

  it("shows a visiting caster's days left on its room's card only", () => {
    const circle: RoomCard = {
      ...forge,
      id: "c1",
      name: "Circle",
      visitDays: 7,
    };

    const html = roomsHtml(
      [circle, forge],
      { canManage: true, isGM: false },
      l,
    );

    expect(html).toContain(esc(`${T}.visit{"room":"Circle","days":"7"}`));
    expect(html.match(/bastion\.rooms\.visit/g)).toHaveLength(1);
  });

  it("offers to ask a visiting caster for a spell, labelled with the room", () => {
    const circle: RoomCard = {
      ...forge,
      id: "c1",
      name: "Circle <b>",
      visitDays: 7,
      spell: "ask",
    };

    const html = roomsHtml([circle], { canManage: true, isGM: false }, l);

    expect(html).toContain('data-ib-room-spell="c1"');
    expect(html).toContain(`>${T}.askSpell</button>`);
    expect(html).toContain(
      `aria-label="${esc(`${T}.askSpellIn{"room":"Circle &lt;b&gt;"}`)}"`,
    );
    expect(html).not.toContain(`${T}.askAway`);
  });

  it("says the owner must be back to ask, instead of the button", () => {
    const circle: RoomCard = { ...forge, visitDays: 7, spell: "away" };

    const html = roomsHtml(
      [circle, forge],
      { canManage: true, isGM: false },
      l,
    );

    expect(html).not.toContain("data-ib-room-spell");
    expect(html.match(new RegExp(`${T}\\.askAway`, "g"))).toHaveLength(1);
  });

  it("labels each button with its room for screen readers", () => {
    const html = roomsHtml([forge], { canManage: true, isGM: true }, l);

    expect(html).toContain(
      `aria-label="${esc(`${T}.storageOf{"room":"Forge <b>"}`).replace("<b>", "&lt;b&gt;")}"`,
    );
    expect(html).toContain(
      esc(
        `${T}.orderIn{"order":"DND5E.FACILITY.Orders.craft.inf","room":"Forge &lt;b&gt;"}`,
      ).replace("&amp;", "&"),
    );
  });

  it("names a Guildhall's guild, without a choice for whoever can't pick", () => {
    const hall: RoomCard = { ...forge, name: "Hall", guild: "bakers" };

    const html = roomsHtml([hall], { canManage: true, isGM: false }, l);

    expect(html).toContain(
      esc(`${T}.guild{"guild":"immersive-bastions.guild.name.bakers"}`),
    );
    expect(html).not.toContain("<select");
    expect(html).not.toContain("data-ib-room-guild");
  });

  it("offers the six guilds to pick, each control labelled with the room, the pick kept across redraws", () => {
    const hall: RoomCard = { ...forge, name: "Hall <b>", guildPick: true };

    const html = roomsHtml([hall], { canManage: true, isGM: false }, l);

    expect(html).toContain(
      `<select data-ib-guild-of="f1" data-ib-keep aria-label="${esc(`${T}.guildOf{"room":"Hall &lt;b&gt;"}`)}">`,
    );
    expect(html.match(/<option value="/g)).toHaveLength(6);
    expect(html).toContain(
      '<option value="thieves">immersive-bastions.guild.name.thieves</option>',
    );
    expect(html).toContain('data-ib-room-guild="f1"');
    expect(html).toContain(`>${T}.chooseGuild</button>`);
    expect(html).toContain(
      `aria-label="${esc(`${T}.chooseGuildIn{"room":"Hall &lt;b&gt;"}`)}"`,
    );
    expect(html).not.toContain(`${T}.guild{`);
    expect(html).not.toContain("selected");
  });

  it("shows the guild chosen as selected when the GM may change it", () => {
    const hall: RoomCard = { ...forge, guild: "masons", guildPick: true };

    const html = roomsHtml([hall], { canManage: true, isGM: true }, l);

    expect(html).toContain('<option value="masons" selected>');
    expect(html.match(/ selected/g)).toHaveLength(1);
    expect(html).toContain(esc(`${T}.guild{"guild"`));
  });

  it("keeps the progress value within the order's days", () => {
    const html = roomsHtml(
      [{ ...forge, progress: { value: 9, max: 7 } }],
      { canManage: false, isGM: false },
      l,
    );

    expect(html).toContain('aria-valuemax="7" aria-valuenow="7"');
  });

  it("says when the character has no rooms", () => {
    expect(roomsHtml([], { canManage: true, isGM: false }, l)).toContain(
      `${T}.none`,
    );
  });
});

describe("a room's running research", () => {
  it("names the topic, the trinket hunt or the spies' creature, escaped", () => {
    // Arrange
    const rooms: RoomCard[] = [
      { ...forge, id: "a", research: { kind: "lore", topic: "Vecna <b>" } },
      { ...forge, id: "b", research: { kind: "trinket" } },
      { ...forge, id: "c", research: { kind: "spies", creature: "Strahd" } },
      { ...forge, id: "d", research: { kind: "spies", creature: "" } },
    ];

    // Act
    const html = roomsHtml(rooms, { canManage: true, isGM: false }, l);

    // Assert
    expect(html).toContain(
      esc(`${T}.research.lore{"topic":"Vecna &lt;b&gt;"}`),
    );
    expect(html).toContain(`${T}.research.trinket`);
    expect(html).toContain(esc(`${T}.research.spiesFor{"creature":"Strahd"}`));
    expect(html).toContain(`${T}.research.spies<`);
  });

  it("names the person the agents watch, boxed, escaped", () => {
    // Arrange
    const rooms: RoomCard[] = [
      { ...forge, id: "w", research: { kind: "watch", person: "Ilyan <b>" } },
    ];

    // Act
    const html = roomsHtml(rooms, { canManage: true, isGM: false }, l);

    // Assert
    expect(html).toContain(
      esc(`${T}.research.watch{"person":"Ilyan &lt;b&gt;"}`),
    );
    expect(html).toContain('class="ib-note"');
  });
});

describe("the Forge of the Artificer rooms' state lines", () => {
  it("boxes a line that says why something waits, escaped, under the research and the mode", () => {
    // Arrange
    const room: RoomCard = {
      ...forge,
      stateLines: [{ text: "Travelling <b>", box: true }, { text: "Plain" }],
      modeLines: [{ text: "Held <i>", box: true }],
      modes: {
        kind: "plane",
        chosen: ["fernia"],
        options: ["fernia"],
        slots: 1,
        canChange: false,
        fixed: 0,
      },
    };

    // Act
    const html = roomsHtml([room], { canManage: true, isGM: false }, l);

    // Assert
    expect(html).toContain('<p class="ib-note">Travelling &lt;b&gt;</p>');
    expect(html).toContain("<p>Plain</p>");
    expect(html).toContain('<p class="ib-note">Held &lt;i&gt;</p>');
    expect(html.indexOf("Plain")).toBeLessThan(html.indexOf(`${T}.mode.plane`));
    expect(html.indexOf(`${T}.mode.plane`)).toBeLessThan(html.indexOf("Held"));
  });

  it("counts creatures kept off defence apart from those who defend", () => {
    // Act
    const html = roomsHtml(
      [{ ...forge, defenders: { count: 1, max: 2, off: 1 } }],
      { canManage: true, isGM: false },
      l,
    );

    // Assert
    expect(html).toContain(
      esc(`${T}.defendersOff{"count":"1","max":"2","off":"1"}`),
    );
  });
});
