import { describe, expect, it, vi } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  markModeSaves,
  meditationCard,
  modeCard,
  saveMode,
  type ModeDeps,
} from "../../src/foundry/room-modes.ts";
import { meditationHtml, modeHtml } from "../../src/foundry/room-modes-view.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

async function setup(
  subtype: string,
  options: {
    gm?: boolean;
    owner?: boolean;
    size?: string;
    confirm?: boolean;
  } = {},
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, subtype, {
    size: options.size ?? "roomy",
  });
  const bastion = await ensureStorage(world, character);
  const gm = memoryGmState();
  const deps: ModeDeps = {
    port: world.port,
    isGM: () => options.gm ?? false,
    canManage: () => options.owner ?? true,
    gm,
    confirm: vi.fn(() => Promise.resolve(options.confirm ?? true)),
    onError: vi.fn(),
  };
  const real = facility as unknown as FacilityItem;
  return { world, character, facility, real, bastion, gm, deps };
}

/** A panel whose selects for the room show these values, in slot order. */
function panel(values: readonly string[]) {
  const selects = values.map((value, i) => ({
    value,
    dataset: { ibModeSlot: String(i) },
  }));
  return { querySelectorAll: () => selects } as unknown as ParentNode;
}

const app = () => ({ render: vi.fn() });

describe("modeCard", () => {
  it("offers the four trainers to the owner at any time", async () => {
    // Arrange
    const ctx = await setup("trainingArea");
    await ctx.facility.setFlag(M, "trainer", "skills");

    // Act
    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

    // Assert
    expect(card).toEqual({
      kind: "trainer",
      chosen: ["skills"],
      options: ["battle", "skills", "unarmed", "weapon"],
      slots: 1,
      canChange: true,
      fixed: 0,
    });
  });

  it("lets the owner change drinks once a turn, the GM any time", async () => {
    // Arrange
    const owner = await setup("pub", { size: "vast" });
    const gm = await setup("pub", { gm: true });
    for (const ctx of [owner, gm])
      await ctx.facility.setFlag(M, "drinks", { value: ["spider"], turn: 0 });

    // Act
    const ownerCard = modeCard(
      owner.real,
      owner.character,
      owner.bastion,
      owner.deps,
    );
    const gmCard = modeCard(gm.real, gm.character, gm.bastion, gm.deps);

    // Assert
    expect(ownerCard).toMatchObject({
      kind: "drinks",
      chosen: ["spider"],
      slots: 2,
      canChange: false,
    });
    expect(gmCard?.canChange).toBe(true);
  });

  it("fixes the owner's books once picked, and gives nobody else a choice", async () => {
    // Arrange
    const owner = await setup("archive", { size: "vast" });
    await owner.facility.setFlag(M, "books", ["arcana"]);
    const other = await setup("archive", { owner: false });

    // Act / Assert
    expect(
      modeCard(owner.real, owner.character, owner.bastion, owner.deps),
    ).toMatchObject({
      kind: "books",
      chosen: ["arcana"],
      slots: 3,
      canChange: true,
      fixed: 1,
    });
    expect(
      modeCard(other.real, other.character, other.bastion, other.deps)
        ?.canChange,
    ).toBe(false);
  });

  it("gives other rooms no mode", async () => {
    const ctx = await setup("smithy");
    expect(
      modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps),
    ).toBeUndefined();
  });
});

describe("saveMode", () => {
  it("saves the trainer", async () => {
    // Arrange
    const ctx = await setup("trainingArea");

    // Act
    await saveMode(
      panel(["weapon"]),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );

    // Assert
    expect(ctx.facility.getFlag(M, "trainer")).toBe("weapon");
  });

  it("saves the drinks with the turn, then refuses the owner a second change", async () => {
    // Arrange
    const ctx = await setup("pub", { size: "vast" });
    await ctx.gm.update(ctx.bastion.id, { turn: 4 });

    // Act
    await saveMode(
      panel(["burden", "positive"]),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );
    await saveMode(
      panel(["sterner", ""]),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );

    // Assert
    expect(ctx.facility.getFlag(M, "drinks")).toEqual({
      value: ["burden", "positive"],
      turn: 4,
    });
  });

  it("asks the owner before saving books, and only adds to them", async () => {
    // Arrange
    const ctx = await setup("archive", { size: "vast" });
    await ctx.facility.setFlag(M, "books", ["arcana"]);

    // Act
    await saveMode(
      panel(["history", "nature", ""]),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );
    const dropped = ctx.facility.getFlag(M, "books");
    await saveMode(
      panel(["arcana", "nature", ""]),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );

    // Assert
    expect(dropped).toEqual(["arcana"]);
    expect(ctx.deps.confirm).toHaveBeenCalledTimes(1);
    expect(ctx.facility.getFlag(M, "books")).toEqual(["arcana", "nature"]);
  });

  it("saves nothing for a user who can't manage the room, or a closed confirmation", async () => {
    // Arrange
    const other = await setup("trainingArea", { owner: false });
    const shy = await setup("archive", { confirm: false });

    // Act
    await saveMode(
      panel(["battle"]),
      other.character,
      other.facility.id,
      app(),
      other.deps,
    );
    await saveMode(
      panel(["arcana"]),
      shy.character,
      shy.facility.id,
      app(),
      shy.deps,
    );

    // Assert
    expect(other.facility.getFlag(M, "trainer")).toBeUndefined();
    expect(shy.facility.getFlag(M, "books")).toBeUndefined();
  });
});

describe("modeHtml", () => {
  const room = { id: "r1", name: "Pub <b>" };

  it("shows what is chosen, escaped, and selects for whoever may change it", () => {
    // Act
    const html = modeHtml(
      {
        ...room,
        modes: {
          kind: "drinks",
          chosen: ["spider"],
          options: ["burden", "spider"],
          slots: 2,
          canChange: true,
          fixed: 0,
        },
      },
      l,
    );

    // Assert
    expect(html).toContain("immersive-bastions.modes.drink.spider");
    expect(html).toContain('data-ib-mode-of="r1"');
    expect(html).toContain('data-ib-mode-slot="1"');
    expect(html).toContain('class="ib-btn" data-ib-room-mode="r1"');
    expect(html).toContain("Pub &lt;b&gt;");
  });

  it("only shows the choice to whoever can't change it, and disables fixed books", () => {
    const shown = modeHtml(
      {
        ...room,
        modes: {
          kind: "trainer",
          chosen: [],
          options: ["battle"],
          slots: 1,
          canChange: false,
          fixed: 0,
        },
      },
      l,
    );
    expect(shown).toContain("bastion.rooms.mode.trainerNone");
    expect(shown).not.toContain("<select");
    const books = modeHtml(
      {
        ...room,
        modes: {
          kind: "books",
          chosen: ["arcana"],
          options: ["arcana", "nature"],
          slots: 3,
          canChange: true,
          fixed: 1,
        },
      },
      l,
    );
    expect(books).toContain('data-ib-mode-slot="0" disabled');
    expect(modeHtml(room, l)).toBe("");
  });
});

describe("markModeSaves", () => {
  /** A select showing `value`, whose saved option is `saved`. */
  const select = (value: string, saved?: string) => ({
    value,
    options: ["", "a", "b"].map((v) => ({
      value: v,
      defaultSelected: v === saved,
    })),
  });

  function box(selects: Record<string, readonly ReturnType<typeof select>[]>) {
    const buttons = Object.keys(selects).map((id) => {
      const classes = new Set(["ib-btn"]);
      return {
        dataset: { ibRoomMode: id },
        classes,
        classList: {
          toggle: (name: string, on: boolean) => {
            if (on) classes.add(name);
            else classes.delete(name);
          },
        },
      };
    });
    return {
      buttons,
      querySelectorAll: (selector: string) => {
        if (selector === "[data-ib-room-mode]") return buttons;
        const id = /data-ib-mode-of="([^"]+)"/.exec(selector)?.[1] ?? "";
        return selects[id] ?? [];
      },
    };
  }

  it("turns a room's Save primary once a pick differs from what is saved", () => {
    // Arrange: r1 as saved, r2 changed, r3 picked where nothing was saved.
    const panel = box({
      r1: [select("a", "a"), select("")],
      r2: [select("b", "a")],
      r3: [select("a")],
    });

    // Act
    markModeSaves(panel as never);

    // Assert
    expect(panel.buttons.map((b) => b.classes.has("ib-primary"))).toEqual([
      false,
      true,
      true,
    ]);
  });

  it("turns it back once the picks are as saved again", () => {
    const changed = select("b", "a");
    const panel = box({ r1: [changed] });
    markModeSaves(panel as never);
    changed.value = "a";

    markModeSaves(panel as never);

    expect(panel.buttons[0]?.classes.has("ib-primary")).toBe(false);
  });
});

describe("pouring from the Pub's card", () => {
  it("offers Pour to an owner at the bastion and to the GM", async () => {
    // Arrange
    const owner = await setup("pub");
    const away = await setup("pub");
    const gm = await setup("pub", { gm: true });
    for (const ctx of [owner, away, gm])
      await ctx.facility.setFlag(M, "drinks", { value: ["spider"], turn: 0 });
    await away.bastion.setFlag(M, "presence", { away: true });
    await gm.bastion.setFlag(M, "presence", { away: true });

    // Act
    const cards = [owner, away, gm].map((ctx) =>
      modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps),
    );

    // Assert
    expect(cards.map((c) => c?.pour)).toEqual([true, false, true]);
  });

  it("draws a Pour button for each drink on tap", () => {
    const html = modeHtml(
      {
        id: "r1",
        name: "Pub",
        modes: {
          kind: "drinks",
          chosen: ["spider", "positive"],
          options: ["spider", "positive"],
          slots: 2,
          canChange: false,
          fixed: 0,
          pour: true,
        },
      },
      l,
    );
    expect(html).toContain(
      'class="ib-btn" data-ib-room-pour="r1" data-ib-drink="spider"',
    );
    expect(html).toContain('data-ib-drink="positive"');
  });
});

describe("Fortify Self on the chamber's card", () => {
  it("offers Meditate to an owner at the bastion, and Stop while it runs", async () => {
    // Arrange
    const ctx = await setup("meditationChamber");

    // Act
    const idle = meditationCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);
    await ctx.bastion.setFlag(M, "meditation", {
      facilityId: ctx.facility.id,
      days: 3,
      startedAt: 1,
    });
    const going = meditationCard(
      ctx.real,
      ctx.character,
      ctx.bastion,
      ctx.deps,
    );

    // Assert
    expect(idle).toEqual({ canStart: true, canStop: false });
    expect(going).toEqual({ days: 3, canStart: false, canStop: true });
  });

  it("offers nothing to start while the owner is away, nor in another room", async () => {
    const away = await setup("meditationChamber");
    await away.bastion.setFlag(M, "presence", { away: true });
    expect(
      meditationCard(away.real, away.character, away.bastion, away.deps),
    ).toEqual({ canStart: false, canStop: false });
    const pub = await setup("pub");
    expect(
      meditationCard(pub.real, pub.character, pub.bastion, pub.deps),
    ).toBeUndefined();
  });

  it("draws the days and the buttons", () => {
    const room = { id: "c1", name: "Chamber" };
    expect(
      meditationHtml(
        { ...room, meditation: { canStart: true, canStop: false } },
        l,
      ),
    ).toContain('class="ib-btn" data-ib-room-meditate="c1"');
    const going = meditationHtml(
      { ...room, meditation: { days: 3, canStart: false, canStop: true } },
      l,
    );
    expect(going).toContain("&quot;days&quot;:&quot;3&quot;");
    expect(going).toContain('class="ib-btn" data-ib-room-stop="c1"');
    expect(meditationHtml(room, l)).toBe("");
  });
});

describe("the Sanctum's Rites for", () => {
  it("offers the owner and the party, named, the owner by default", async () => {
    // Arrange
    const ctx = await setup("sanctum");
    const friend = ctx.world.actors[0];
    const other = new (
      ctx.character.constructor as new (d: object) => typeof ctx.character
    )({
      name: "Ally",
      type: "character",
      ownership: { default: 0, player2: 3 },
    });
    ctx.world.actors.push(other);

    // Act
    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

    // Assert
    expect(friend).toBe(ctx.character);
    expect(card).toMatchObject({
      kind: "rites",
      chosen: [],
      slots: 1,
      canChange: true,
      fixed: 0,
    });
    expect(card?.options).toEqual([other.uuid, ctx.character.uuid]);
    expect(card?.labels).toEqual({
      [other.uuid]: "Ally",
      [ctx.character.uuid]: "Hero",
    });
  });

  it("saves the pick on the facility, and names the pick in the view", async () => {
    const ctx = await setup("sanctum");
    await saveMode(
      panel([ctx.character.uuid]),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );
    expect(ctx.facility.getFlag(M, "beneficiary")).toBe(ctx.character.uuid);
    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);
    const html = modeHtml(
      { id: "r1", name: "Sanctum", ...(card ? { modes: card } : {}) },
      l,
    );
    expect(html).toContain(
      `${M}.bastion.rooms.mode.rites{&quot;names&quot;:&quot;Hero&quot;}`,
    );
    expect(html).toContain(
      `<option value="${ctx.character.uuid}" selected>Hero</option>`,
    );
  });

  it("says the owner benefits when nobody is named", async () => {
    const ctx = await setup("sanctum", { owner: false });
    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);
    const room = {
      id: "r1",
      name: "Sanctum",
      ...(card ? { modes: card } : {}),
    };
    expect(modeHtml(room, l)).toBe(`<p>${M}.bastion.rooms.mode.ritesNone</p>`);
  });
});

describe("the Workshop's tools and the Garden's type (M6 part 4)", () => {
  const SIX = [
    "carpenter",
    "cobbler",
    "glassblower",
    "jeweler",
    "leatherworker",
    "mason",
  ];

  it("offers the eleven artisan's tools in six slots, nine when Vast", async () => {
    const roomy = await setup("workshop");
    const vast = await setup("workshop", { size: "vast" });
    const card = modeCard(
      roomy.real,
      roomy.character,
      roomy.bastion,
      roomy.deps,
    );
    expect(card).toMatchObject({ kind: "tools", slots: 6, canChange: true });
    expect(card?.options).toHaveLength(11);
    const big = modeCard(vast.real, vast.character, vast.bastion, vast.deps);
    expect(big?.slots).toBe(9);
  });

  it("saves the owner's tools once confirmed, then keeps them", async () => {
    const ctx = await setup("workshop");
    await saveMode(panel(SIX), ctx.character, ctx.facility.id, app(), ctx.deps);
    expect(ctx.facility.getFlag(M, "workshopTools")).toEqual(SIX);
    expect(ctx.deps.confirm).toHaveBeenCalledOnce();
    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);
    expect(card).toMatchObject({ canChange: false, fixed: 6 });

    await saveMode(
      panel(["potter", ...SIX.slice(1)]),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );
    expect(ctx.facility.getFlag(M, "workshopTools")).toEqual(SIX);
  });

  it("saves nothing when the owner cancels", async () => {
    const ctx = await setup("workshop", { confirm: false });
    await saveMode(
      panel(["mason"]),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );
    expect(ctx.facility.getFlag(M, "workshopTools")).toBeUndefined();
  });

  it("lets a GM change the tools at once", async () => {
    const ctx = await setup("workshop", { gm: true });
    await ctx.facility.setFlag(M, "workshopTools", SIX);
    await saveMode(
      panel(["potter"]),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );
    expect(ctx.facility.getFlag(M, "workshopTools")).toEqual(["potter"]);
    expect(ctx.deps.confirm).not.toHaveBeenCalled();
  });

  it("lets the owner pick the Garden's type once", async () => {
    const ctx = await setup("garden");
    const before = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);
    expect(before).toMatchObject({ kind: "garden", slots: 1, canChange: true });
    await saveMode(
      panel(["herb"]),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );
    expect(ctx.facility.getFlag(M, "gardenTypes")).toEqual(["herb"]);
    await saveMode(
      panel(["food"]),
      ctx.character,
      ctx.facility.id,
      app(),
      ctx.deps,
    );
    expect(ctx.facility.getFlag(M, "gardenTypes")).toEqual(["herb"]);
    const after = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);
    expect(after?.canChange).toBe(false);
  });

  it("shows the hint once something is chosen", async () => {
    const ctx = await setup("garden");
    await ctx.facility.setFlag(M, "gardenTypes", ["food"]);
    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);
    const html = modeHtml(
      { id: "r1", name: "Garden", ...(card ? { modes: card } : {}) },
      l,
    );
    expect(html).toContain("gardenHint");
    expect(html).toContain("immersive-bastions.modes.garden.food");
  });
});
