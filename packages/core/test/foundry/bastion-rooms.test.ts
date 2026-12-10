import { describe, expect, it, vi } from "vitest";
import { ensureRoomContainer } from "../../src/foundry/bastion-actor.ts";
import { roomsPart, type RoomsDeps } from "../../src/foundry/bastion-rooms.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
} from "../fakes.ts";

const M = "immersive-bastions";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

async function setup(isGM = false, canManage = true) {
  const world = fakeWorld();
  const use = vi.fn(() => Promise.resolve({}));
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 3, max: 7, order: "craft", paid: true },
    hirelings: { value: ["Actor.h"], max: 2 },
  });
  const order = { id: "act", type: "order", order: "craft", use };
  (facility.system as Record<string, unknown>).activities = {
    get: (id: string) => (id === "act" ? order : undefined),
    values: () => [order],
  };
  const bastion = await ensureStorage(world, character);
  await ensureRoomContainer(bastion, facility as unknown as FacilityItem);
  const openPresets = vi.fn();
  const deps: RoomsDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => isGM,
    canManage: () => canManage,
    canUserManage: () => true,
    recipients: () => [],
    categoryOf: () => undefined,
    boundRegions: () => [{ uuid: "Scene.s.Region.r", scene: "Keep" }],
    openPresets,
    confirm: vi.fn(() => Promise.resolve(true)),
    browseItem: vi.fn(() => Promise.resolve(null)),
    wizardList: vi.fn(() => Promise.resolve(undefined)),
  };
  return { world, character, facility, bastion, deps, use, openPresets };
}

/**
 * A panel whose click handler the test calls with a button; its query
 * finds a guild select showing `guild`, if given.
 */
function panel(guild?: string) {
  const handlers: ((event: object) => void)[] = [];
  const changes: ((event: object) => void)[] = [];
  const selects: string[] = [];
  return {
    handlers,
    selects,
    addEventListener: (event: string, fn: (event: object) => void) => {
      if (event === "click") handlers.push(fn);
      if (event === "change") changes.push(fn);
    },
    querySelectorAll: (_selector: string): readonly object[] => [],
    change(target: object) {
      for (const fn of changes) fn({ target });
    },
    querySelector: (selector: string) => {
      if (guild === undefined || !selector.includes("data-ib-guild-of"))
        return null;
      selects.push(selector);
      return { value: guild };
    },
    click(dataset: Record<string, string>, times = 1) {
      const button = { dataset, disabled: false };
      for (let i = 0; i < times; i++)
        for (const fn of handlers) fn({ target: { closest: () => button } });
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A freshly drawn panel holding these buttons, pressed by their place. */
function drawnPanel(datasets: readonly Record<string, string>[]) {
  const handlers: ((event: object) => void)[] = [];
  const buttons = datasets.map((dataset) => ({ dataset, disabled: false }));
  return {
    buttons,
    addEventListener: (event: string, fn: (event: object) => void) => {
      if (event === "click") handlers.push(fn);
    },
    querySelector: () => null,
    querySelectorAll: () => buttons,
    press(at: number) {
      for (const fn of handlers) fn({ target: { closest: () => buttons[at] } });
    },
  };
}

const CIRCLE = "circleRoom000001";
const R = "immersive-bastions.bastion.rooms";

/** A Teleportation Circle whose caster has 7 days left. */
async function visiting(
  character: FakeActor,
  bastion: FakeActor,
  away = false,
): Promise<void> {
  character.addItem({
    _id: CIRCLE,
    name: "Circle",
    type: "facility",
    system: {
      type: { value: "special", subtype: "teleportationCircle" },
      progress: { value: 0, max: null, order: "", paid: false },
      craft: { item: null, quantity: 1 },
      disabled: false,
    },
  });
  await bastion.setFlag("immersive-bastions", "visits", {
    [CIRCLE]: { daysLeft: 7 },
  });
  if (away)
    await bastion.setFlag("immersive-bastions", "presence", { away: true });
}

describe("roomsPart", () => {
  it("lets the GM draw rooms on the viewed scene, from the slot bar and each card", async () => {
    // Arrange
    const { character, facility, deps } = await setup(true);
    const drawRooms = vi.fn();
    const gm: RoomsDeps = {
      ...deps,
      viewedScene: () => ({ name: "Keep", bound: new Set() }),
      drawRooms,
    };
    const p = panel();

    // Act
    const html = roomsPart.html(character, gm, l);
    const app = { render: vi.fn() };
    roomsPart.wire(p as unknown as Element, app, character, gm);
    p.click({ ibRoomDrawAll: "" });

    // Assert
    expect(html).toContain("data-ib-room-draw-all");
    expect(html).toContain(`data-ib-room-draw="${facility.id}"`);
    expect(html).toContain(
      `immersive-bastions.draw.place.elsewhere{&quot;scenes&quot;:&quot;Keep&quot;,&quot;scene&quot;:&quot;Keep&quot;}`,
    );
    expect(drawRooms).toHaveBeenCalledWith(
      [{ uuid: facility.uuid, name: "Smithy" }],
      app,
    );
  });

  it("shows players neither the drawing line nor where a facility is", async () => {
    const { character, deps } = await setup(false);

    const html = roomsPart.html(
      character,
      { ...deps, viewedScene: () => undefined, drawRooms: vi.fn() },
      l,
    );

    expect(html).not.toContain("immersive-bastions.draw");
  });

  it("shows each room with its state, progress, staff and buttons", async () => {
    const { character, deps } = await setup(true);

    const html = roomsPart.html(character, deps, l);

    expect(html).toContain("Smithy");
    expect(html).toContain("immersive-bastions.guide.about.smithy");
    expect(html).toContain('aria-valuenow="3"');
    expect(html).toContain("data-ib-room-storage=");
    expect(html).toContain('data-ib-room-order="');
    expect(html).toContain('data-ib-room-presets="Scene.s.Region.r"');
  });

  it("shows a Storehouse's goods and what its running Trade order buys", async () => {
    // Arrange
    const { character, facility, deps } = await setup();
    await facility.update({
      "system.type": { value: "special", subtype: "storehouse" },
      "system.progress": { value: 1, max: 7, order: "trade", paid: true },
      "system.trade": {
        stock: { value: 120, max: 500 },
        profit: 10,
        pending: { operation: "buy", value: 200, creatures: [] },
      },
    });

    // Act
    const html = roomsPart.html(character, deps, l);

    // Assert
    expect(html).toContain(
      "immersive-bastions.trade.goodsProfit{&quot;value&quot;:&quot;120&quot;",
    );
    expect(html).toContain(
      "immersive-bastions.trade.buying{&quot;value&quot;:&quot;200&quot;}",
    );
  });

  it("says what a basic facility is for, without repeating that it's idle", async () => {
    // Arrange
    const { character, deps } = await setup();
    character.addItem({
      name: "Bedroom",
      type: "facility",
      system: {
        type: { value: "basic", subtype: "bedroom" },
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
        disabled: false,
      },
    });

    // Act
    const html = roomsPart.html(character, deps, l);

    // Assert
    expect(html).toContain("immersive-bastions.guide.about.basic");
    expect(html).not.toContain("immersive-bastions.console.outcome.idle");
  });

  it("names a book room's book and says what the module does with it", async () => {
    // Arrange
    const { character, deps } = await setup();
    character.addItem({
      name: "Harper Hideout",
      type: "facility",
      system: {
        identifier: "harper-hideout",
        type: { value: "special", subtype: "" },
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
        disabled: false,
      },
    });

    // Act
    const html = roomsPart.html(character, deps, l);

    // Assert
    expect(html).toContain(
      '<span class="ib-chip">immersive-bastions.books.hof</span>',
    );
    expect(html).toContain("immersive-bastions.books.about.harper-hideout");
    expect(html.match(/ib-chip/g)).toHaveLength(1);
  });

  it("shows the Emerald Enclave Grove's space left", async () => {
    // Arrange
    const { character, deps } = await setup();
    character.addItem({
      name: "Emerald Enclave Grove",
      type: "facility",
      system: {
        identifier: "emerald-enclave-grove",
        type: { value: "special", subtype: "menagerie" },
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
        defenders: { value: [], max: 16 },
        disabled: false,
      },
    });

    // Act
    const html = roomsPart.html(character, deps, l);

    // Assert: two Large, or eight Small or Medium, in an empty Grove
    expect(html).toContain(
      "immersive-bastions.grove.space{&quot;large&quot;:&quot;2&quot;,&quot;small&quot;:&quot;8&quot;}",
    );
    expect(html).toContain(
      "immersive-bastions.bastion.rooms.defenders{&quot;count&quot;:&quot;0&quot;,&quot;max&quot;:&quot;16&quot;}",
    );
    expect(html).not.toContain("immersive-bastions.guide.about.menagerie");
  });

  it("shows no space line for the Construct Forge, which has no limit", async () => {
    // Arrange
    const { character, deps } = await setup();
    character.addItem({
      name: "Construct Forge",
      type: "facility",
      system: {
        identifier: "construct-forge",
        type: { value: "special", subtype: "" },
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
        defenders: { value: [], max: null },
        disabled: false,
      },
    });

    // Act
    const html = roomsPart.html(character, deps, l);

    // Assert
    expect(html).toContain("immersive-bastions.books.about.construct-forge");
    expect(html).not.toContain("immersive-bastions.grove.space");
  });

  it("shows a visiting caster on its room's card", async () => {
    // Arrange
    const { character, bastion, deps } = await setup();
    await visiting(character, bastion);

    // Act
    const html = roomsPart.html(character, deps, l);

    // Assert
    expect(html).toContain("immersive-bastions.bastion.rooms.visit");
    expect(html).toContain("&quot;days&quot;:&quot;7&quot;");
    expect(html.match(/bastion\.rooms\.visit/g)).toHaveLength(1);
  });

  it("opens the room's storage", async () => {
    // Arrange
    const { character, bastion, facility, deps } = await setup();
    const container = bastion.items.find(
      (i) => i.getFlag("immersive-bastions", "facilityUuid") === facility.uuid,
    );
    const render = vi.fn();
    Object.assign(container ?? {}, { sheet: { render } });
    const p = panel();
    roomsPart.wire(
      p as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    // Act
    p.click({ ibRoomStorage: facility.id });

    // Assert
    expect(render).toHaveBeenCalledWith(true);
  });

  it("opens the facility's sheet from its name", async () => {
    const { character, facility, deps } = await setup();
    const render = vi.fn();
    Object.assign(facility, { sheet: { render } });
    const p = panel();
    roomsPart.wire(
      p as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    p.click({ ibRoomSheet: facility.id });

    expect(render).toHaveBeenCalledWith(true);
  });

  it("deletes a facility through dnd5e's own confirmation, for those who manage it", async () => {
    // Arrange
    const owner = await setup();
    const other = await setup(false, false);
    const asks = [owner, other].map(({ character, facility, deps }) => {
      const deleteDialog = vi.fn(() => Promise.resolve());
      Object.assign(facility, { deleteDialog });
      const p = panel();
      roomsPart.wire(
        p as unknown as Element,
        { render: vi.fn() },
        character,
        deps,
      );

      // Act
      p.click({ ibRoomDelete: facility.id });
      return deleteDialog;
    });

    // Assert
    expect(asks[0]).toHaveBeenCalledTimes(1);
    expect(asks[1]).not.toHaveBeenCalled();
  });

  it("counts the slots above the cards and offers dnd5e's picker", async () => {
    // Arrange: level 9, one special facility of four, no basic one
    const { character, deps } = await setup();
    const g = globalThis as { CONFIG?: unknown };
    g.CONFIG = {
      DND5E: {
        facilities: { advancement: { basic: { 5: 2 }, special: { 9: 4 } } },
      },
    };

    // Act
    const html = roomsPart.html(character, deps, l);
    delete g.CONFIG;

    // Assert
    expect(html).toContain(
      `${M}.bastion.rooms.slots.special{&quot;value&quot;:&quot;1&quot;,&quot;max&quot;:&quot;4&quot;}`,
    );
    expect(html).toContain('data-ib-room-choose="special"');
    expect(html).toContain(`${M}.bastion.rooms.chooseBasic`);
    expect(html.indexOf("data-ib-room-choose")).toBeLessThan(
      html.indexOf("data-ib-room-card"),
    );
  });

  it("chooses a facility through the character sheet's own picker, for those who manage it", async () => {
    // Arrange
    const owner = await setup();
    const other = await setup(false, false);
    const asks = [owner, other].map(({ character, deps }) => {
      const findItem = vi.fn(() => Promise.resolve());
      Object.assign(character, {
        sheet: { options: { actions: { findItem } } },
      });
      const p = panel();
      roomsPart.wire(
        p as unknown as Element,
        { render: vi.fn() },
        character,
        deps,
      );

      // Act
      p.click({ ibRoomChoose: "special" });
      p.click({ ibRoomChoose: "anything" });
      return findItem;
    });

    // Assert
    expect(asks[0]).toHaveBeenCalledTimes(1);
    expect(asks[0]).toHaveBeenCalledWith(expect.anything(), {
      dataset: { itemType: "facility", facilityType: "special" },
    });
    expect(asks[1]).not.toHaveBeenCalled();
  });

  it("issues an order through dnd5e's own use", async () => {
    const { character, facility, deps, use } = await setup();
    const p = panel();
    const app = { render: vi.fn() };
    roomsPart.wire(p as unknown as Element, app, character, deps);

    p.click({ ibRoomOrder: `${facility.id}:act` });
    await flush();

    expect(use).toHaveBeenCalledTimes(1);
    expect(app.render).toHaveBeenCalled();
  });

  it("starts once when a card's button is pressed twice: an order, Delete, a guild", async () => {
    // Arrange: dnd5e's dialogs and the owner's confirm, not yet answered
    const { character, facility, deps, use } = await setup();
    use.mockImplementation(() => new Promise(() => undefined));
    const deleteDialog = vi.fn(() => new Promise(() => undefined));
    Object.assign(facility, { deleteDialog });
    await guildhall(character);
    vi.mocked(deps.confirm).mockImplementation(
      () => new Promise(() => undefined),
    );
    const p = panel("bakers");
    roomsPart.wire(
      p as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    // Act
    p.click({ ibRoomOrder: `${facility.id}:act` }, 2);
    p.click({ ibRoomDelete: facility.id }, 2);
    p.click({ ibRoomGuild: HALL }, 2);
    await flush();

    // Assert
    expect(use).toHaveBeenCalledTimes(1);
    expect(deleteDialog).toHaveBeenCalledTimes(1);
    expect(deps.confirm).toHaveBeenCalledTimes(1);
  });

  it("keeps a card's button off in a redraw while its work runs, then on again", async () => {
    // Arrange: dnd5e's dialog for the order not yet answered, and the
    // window drawn again meanwhile, with a new button for the same order
    const { character, facility, deps, use } = await setup();
    let answer = (): void => undefined;
    use.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = () => {
            resolve({});
          };
        }),
    );
    const order = { ibRoomOrder: `${facility.id}:act` };
    const other = { ibRoomOrder: "otherRoom000001:act" };
    const app = { render: vi.fn() };
    const wired = (datasets: readonly Record<string, string>[]) => {
      const p = drawnPanel(datasets);
      roomsPart.wire(p as unknown as Element, app, character, deps);
      return p;
    };
    wired([order]).press(0);
    const redrawn = wired([order, other]);

    // Act
    redrawn.press(0);
    const whileOpen = redrawn.buttons.map((b) => b.disabled);
    answer();
    await flush();

    // Assert
    expect(use).toHaveBeenCalledTimes(1);
    expect(whileOpen).toEqual([true, false]);
    expect(redrawn.buttons[0]?.disabled).toBe(false);
  });

  it("opens a room's presets for the GM", async () => {
    const { character, deps, openPresets } = await setup(true);
    const p = panel();
    roomsPart.wire(
      p as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    p.click({ ibRoomPresets: "Scene.s.Region.r" });

    expect(openPresets).toHaveBeenCalledWith("Scene.s.Region.r");
  });

  it("ignores clicks on anything else, and orders it can't find", async () => {
    const { character, deps, use } = await setup();
    const p = panel();
    roomsPart.wire(
      p as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    p.click({});
    p.click({ ibRoomOrder: "nope:act" });
    p.click({ ibRoomStorage: "nope" });
    await flush();

    expect(use).not.toHaveBeenCalled();
    expect(deps.onError).not.toHaveBeenCalled();
  });

  it("lets the owner at the bastion and the GM ask the caster for a spell", async () => {
    // Arrange
    const owner = await setup();
    const gm = await setup(true);
    const other = await setup(false, false);
    for (const ctx of [owner, gm, other])
      await visiting(ctx.character, ctx.bastion);

    // Act
    const [ownerHtml, gmHtml, otherHtml] = [owner, gm, other].map((ctx) =>
      roomsPart.html(ctx.character, ctx.deps, l),
    );

    // Assert
    expect(ownerHtml).toContain(`data-ib-room-spell="${CIRCLE}"`);
    expect(ownerHtml).toContain(
      `aria-label="${R}.askSpellIn{&quot;room&quot;:&quot;Circle&quot;}"`,
    );
    expect(gmHtml).toContain(`data-ib-room-spell="${CIRCLE}"`);
    expect(otherHtml).not.toContain("data-ib-room-spell");
    expect(otherHtml).not.toContain(`${R}.askAway`);
  });

  it("leaves the ask out for an owner who is away, with a note, but not for the GM", async () => {
    const owner = await setup();
    const gm = await setup(true);
    await visiting(owner.character, owner.bastion, true);
    await visiting(gm.character, gm.bastion, true);

    const ownerHtml = roomsPart.html(owner.character, owner.deps, l);
    const gmHtml = roomsPart.html(gm.character, gm.deps, l);

    expect(ownerHtml).not.toContain("data-ib-room-spell");
    expect(ownerHtml).toContain(`${R}.askAway`);
    expect(gmHtml).toContain(`data-ib-room-spell="${CIRCLE}"`);
    expect(gmHtml).not.toContain(`${R}.askAway`);
  });

  it("asks the caster for a spell from the room's button", async () => {
    // Arrange
    const { character, bastion, deps } = await setup();
    await visiting(character, bastion);
    const p = panel();
    roomsPart.wire(
      p as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    // Act
    p.click({ ibRoomSpell: CIRCLE });
    await flush();

    // Assert
    expect(deps.browseItem).toHaveBeenCalledTimes(1);
    expect(deps.onError).not.toHaveBeenCalled();
  });
});

const HALL = "guildRoom0000001";

/** A Guildhall, its guild set when given. */
async function guildhall(character: FakeActor, guild?: string) {
  const hall = character.addItem({
    _id: HALL,
    name: "Hall",
    type: "facility",
    system: {
      type: { value: "special", subtype: "guildhall" },
      progress: { value: 0, max: null, order: "", paid: false },
      craft: { item: null, quantity: 1 },
      disabled: false,
    },
  });
  if (guild) await hall.setFlag("immersive-bastions", "guild", guild);
  return hall;
}

describe("the Guildhall's guild on its card", () => {
  it("lets the owner pick while unset, the GM at any time, nobody else", async () => {
    // Arrange
    const owner = await setup();
    const gm = await setup(true);
    const other = await setup(false, false);
    for (const ctx of [owner, gm, other]) await guildhall(ctx.character);
    const ownerSet = await setup();
    const gmSet = await setup(true);
    await guildhall(ownerSet.character, "brewers");
    await guildhall(gmSet.character, "brewers");

    // Act
    const html = [owner, gm, other, ownerSet, gmSet].map((ctx) =>
      roomsPart.html(ctx.character, ctx.deps, l),
    );

    // Assert
    expect(html[0]).toContain(`data-ib-guild-of="${HALL}"`);
    expect(html[1]).toContain(`data-ib-guild-of="${HALL}"`);
    expect(html[2]).not.toContain("data-ib-guild-of");
    expect(html[3]).not.toContain("data-ib-guild-of");
    expect(html[3]).toContain("guild.name.brewers");
    expect(html[4]).toContain(`data-ib-room-guild="${HALL}"`);
    expect(html[4]).toContain('<option value="brewers" selected>');
  });

  it("offers no guild on other rooms", async () => {
    const { character, deps } = await setup(true);

    expect(roomsPart.html(character, deps, l)).not.toContain("<select");
  });

  it("saves the owner's pick on the facility once confirmed", async () => {
    // Arrange
    const { character, deps } = await setup();
    const hall = await guildhall(character);
    const p = panel("bakers");
    const app = { render: vi.fn() };
    roomsPart.wire(p as unknown as Element, app, character, deps);

    // Act
    p.click({ ibRoomGuild: HALL });
    await flush();

    // Assert
    expect(p.selects).toEqual([`select[data-ib-guild-of="${HALL}"]`]);
    expect(deps.confirm).toHaveBeenCalledWith(
      `${R}.guildTitle`,
      `${R}.guildConfirm {"guild":"immersive-bastions.guild.name.bakers","room":"Hall"}`,
    );
    expect(hall.getFlag("immersive-bastions", "guild")).toBe("bakers");
    expect(app.render).toHaveBeenCalled();
  });

  it("keeps the guild when the owner says no", async () => {
    const { character, deps } = await setup();
    const hall = await guildhall(character);
    vi.mocked(deps.confirm).mockResolvedValueOnce(false);
    const p = panel("bakers");
    roomsPart.wire(
      p as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    p.click({ ibRoomGuild: HALL });
    await flush();

    expect(hall.getFlag("immersive-bastions", "guild")).toBeUndefined();
  });

  it("keeps a guild chosen elsewhere while the owner's dialog was open", async () => {
    // Arrange: another client saves a guild before the owner says yes
    const { character, deps } = await setup();
    const hall = await guildhall(character);
    vi.mocked(deps.confirm).mockImplementationOnce(async () => {
      await hall.setFlag("immersive-bastions", "guild", "masons");
      return true;
    });
    const p = panel("bakers");
    const app = { render: vi.fn() };
    roomsPart.wire(p as unknown as Element, app, character, deps);

    // Act
    p.click({ ibRoomGuild: HALL });
    await flush();

    // Assert
    expect(hall.getFlag("immersive-bastions", "guild")).toBe("masons");
    expect(deps.onError).not.toHaveBeenCalled();
  });

  it("lets the GM change a guild without asking, but not the owner", async () => {
    // Arrange
    const gm = await setup(true);
    const owner = await setup();
    const gmHall = await guildhall(gm.character, "brewers");
    const ownerHall = await guildhall(owner.character, "brewers");
    const gmPanel = panel("thieves");
    const ownerPanel = panel("thieves");
    roomsPart.wire(
      gmPanel as unknown as Element,
      { render: vi.fn() },
      gm.character,
      gm.deps,
    );
    roomsPart.wire(
      ownerPanel as unknown as Element,
      { render: vi.fn() },
      owner.character,
      owner.deps,
    );

    // Act
    gmPanel.click({ ibRoomGuild: HALL });
    ownerPanel.click({ ibRoomGuild: HALL });
    await flush();

    // Assert
    expect(gmHall.getFlag("immersive-bastions", "guild")).toBe("thieves");
    expect(gm.deps.confirm).not.toHaveBeenCalled();
    expect(ownerHall.getFlag("immersive-bastions", "guild")).toBe("brewers");
  });

  it("writes nothing for a guild it doesn't know or a room that is gone", async () => {
    const { character, deps } = await setup(true);
    const hall = await guildhall(character);
    const p = panel("pirates");
    roomsPart.wire(
      p as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    p.click({ ibRoomGuild: HALL });
    p.click({ ibRoomGuild: "gone" });
    await flush();

    expect(hall.getFlag("immersive-bastions", "guild")).toBeUndefined();
    expect(deps.onError).not.toHaveBeenCalled();
  });
});

describe("research on a room's card", () => {
  it("shows the recorded note while research runs, else the room's own", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "library" },
      "system.progress": { value: 1, max: 7, order: "research", paid: false },
    });
    await ctx.facility.setFlag(M, "researchNote", {
      kind: "lore",
      topic: "Own",
    });

    // Act
    const before = roomsPart.html(ctx.character, ctx.deps, l);
    await ctx.bastion.setFlag(M, `orderRecords.${ctx.facility.id}`, {
      entryId: null,
      order: "research",
      craftItem: null,
      quantity: 1,
      buildingSize: null,
      size: "",
      trade: null,
      days: 7,
      costGp: 0,
      recruit: null,
      note: { kind: "lore", topic: "Recorded" },
      issuedAt: 1,
      by: "player1",
    });
    const after = roomsPart.html(ctx.character, ctx.deps, l);

    // Assert
    expect(before).toContain("Own");
    expect(after).toContain("Recorded");
    expect(after).not.toContain("Own");
  });

  it("shows nothing when the room runs another order", async () => {
    const ctx = await setup();
    await ctx.facility.setFlag(M, "researchNote", {
      kind: "lore",
      topic: "Own",
    });
    expect(roomsPart.html(ctx.character, ctx.deps, l)).not.toContain("Own");
  });

  it("shows a helm's destination while its Travel runs", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "" },
      "system.identifier": "lyrandar-helm",
      "system.progress": { value: 1, max: 7, order: "empower", paid: false },
    });
    await ctx.facility.setFlag(M, "researchNote", {
      kind: "travel",
      destination: "Stormreach",
    });

    // Act
    const html = roomsPart.html(ctx.character, ctx.deps, l);

    // Assert
    expect(html).toContain("research.travel");
    expect(html).toContain("Stormreach");
  });
});

describe("a room's mode on its card", () => {
  it("shows a Pub's drinks and saves the owner's pick", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "pub" },
    });
    const html = roomsPart.html(ctx.character, ctx.deps, l);
    const box = panel();
    const selects = [{ value: "positive", dataset: { ibModeSlot: "0" } }];
    Object.assign(box, { querySelectorAll: () => selects });
    roomsPart.wire(box as never, { render: vi.fn() }, ctx.character, ctx.deps);

    // Act
    box.click({ ibRoomMode: ctx.facility.id });
    await flush();

    // Assert
    expect(html).toContain(`data-ib-room-mode="${ctx.facility.id}"`);
    expect(ctx.facility.getFlag(M, "drinks")).toEqual({
      value: ["positive"],
      turn: 0,
    });
  });

  it("turns Save primary when drawn with a changed pick, and on each change", async () => {
    // Arrange: a pick kept over a redraw, not what is saved.
    const ctx = await setup();
    const marks: boolean[] = [];
    const save = {
      dataset: { ibRoomMode: ctx.facility.id },
      classList: {
        toggle: (_name: string, on: boolean) => marks.push(on),
      },
    };
    const pick = {
      value: "positive",
      options: [{ value: "positive", defaultSelected: false }],
    };
    const box = panel();
    Object.assign(box, {
      querySelectorAll: (selector: string) =>
        selector === "[data-ib-room-mode]" ? [save] : [pick],
    });

    // Act
    roomsPart.wire(box as never, { render: vi.fn() }, ctx.character, ctx.deps);
    pick.value = "";
    box.change({ matches: (s: string) => s === "select[data-ib-mode-of]" });
    box.change({ matches: () => false });

    // Assert
    expect(marks).toEqual([true, false]);
  });
});

describe("an order's lock on its card (PLAN-PLAY-FIXES.md 6)", () => {
  async function recorded(isGM: boolean, lockedAt?: number) {
    const ctx = await setup(isGM);
    // An open order has made no progress.
    await ctx.facility.update({ "system.progress.value": 0 });
    await ctx.bastion.setFlag(M, `orderRecords.${ctx.facility.id}`, {
      order: "craft",
      craftItem: null,
      quantity: 1,
      buildingSize: null,
      size: "",
      trade: null,
      days: 7,
      entryId: null,
      costGp: 0,
      recruit: null,
      issuedAt: 1,
      by: "player1",
      note: null,
      trainer: null,
      beneficiary: null,
      ...(lockedAt === undefined ? {} : { lockedAt }),
    });
    return ctx;
  }

  it("shows the owner an open order with Change and Cancel", async () => {
    const ctx = await recorded(false);

    const html = roomsPart.html(ctx.character, ctx.deps, l);

    expect(html).toContain("immersive-bastions.orderChange.badge.open");
    expect(html).toContain("immersive-bastions.orderChange.line.manual");
    expect(html).toContain(`data-ib-order-change="${ctx.facility.id}"`);
    expect(html).toContain(`data-ib-order-cancel="${ctx.facility.id}"`);
  });

  it("shows the owner a locked order without buttons", async () => {
    const ctx = await recorded(false, 5);

    const html = roomsPart.html(ctx.character, ctx.deps, l);

    expect(html).toContain("immersive-bastions.orderChange.line.locked");
    expect(html).not.toContain("data-ib-order-cancel");
  });

  it("gives a GM Cancel on a locked order", async () => {
    const ctx = await recorded(true, 5);

    expect(roomsPart.html(ctx.character, ctx.deps, l)).toContain(
      `data-ib-order-cancel="${ctx.facility.id}"`,
    );
  });

  it("wires Cancel to the GM's client once agreed", async () => {
    // Arrange: no Foundry dialog in tests, so nothing is sent
    const ctx = await recorded(false);
    const p = panel();
    const app = { render: vi.fn() };

    // Act
    roomsPart.wire(p as never, app, ctx.character, ctx.deps);
    p.click({ ibOrderCancel: ctx.facility.id });
    await flush();

    // Assert
    expect(ctx.deps.askGm).not.toHaveBeenCalled();
    expect(app.render).toHaveBeenCalled();
  });
});

describe("the Museum's study on its card", () => {
  it("draws Study for the picked treasure and asks the GM's client on a click", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "" },
      "system.identifier": "museum",
    });
    await ctx.facility.setFlag(M, "origins", ["khyber"]);
    const html = roomsPart.html(ctx.character, ctx.deps, l);
    const box = panel();
    roomsPart.wire(box as never, { render: vi.fn() }, ctx.character, ctx.deps);

    // Act
    box.click({ ibRoomStudy: ctx.facility.id, ibOrigin: "khyber" });
    box.click({ ibRoomStudy: ctx.facility.id });
    await flush();

    // Assert
    expect(html).toContain(
      `data-ib-room-study="${ctx.facility.id}" data-ib-origin="khyber"`,
    );
    expect(ctx.deps.askGm).toHaveBeenCalledWith("benefitAction", {
      characterUuid: ctx.character.uuid,
      action: "study",
      facilityId: ctx.facility.id,
      origin: "khyber",
    });
    expect(ctx.deps.askGm).toHaveBeenCalledWith("benefitAction", {
      characterUuid: ctx.character.uuid,
      action: "endStudy",
      facilityId: ctx.facility.id,
    });
  });
});
