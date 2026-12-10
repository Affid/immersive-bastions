import { describe, expect, it, vi } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  askStudy,
  studyCard,
  studyField,
} from "../../src/foundry/museum-card.ts";
import { studyHtml, studyLineHtml } from "../../src/foundry/museum-view.ts";
import {
  modeCard,
  saveMode,
  type ModeDeps,
} from "../../src/foundry/room-modes.ts";
import { modeHtml } from "../../src/foundry/room-modes-view.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
} from "../fakes.ts";

const M = "immersive-bastions";
const FIVE = ["argonnessen", "ashtakala", "dhakaan", "khyber", "xendrik"];

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

async function setup(
  options: { gm?: boolean; size?: string; confirm?: boolean } = {},
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: "museum",
    size: options.size ?? "roomy",
  });
  const bastion = await ensureStorage(world, character);
  const deps: ModeDeps = {
    port: world.port,
    isGM: () => options.gm ?? false,
    canManage: () => true,
    gm: memoryGmState(),
    confirm: vi.fn(() => Promise.resolve(options.confirm ?? true)),
    onError: vi.fn(),
  };
  const real = facility as unknown as FacilityItem;
  return { world, character, facility, real, bastion, deps };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

function panel(values: readonly string[]) {
  const selects = values.map((value, i) => ({
    value,
    dataset: { ibModeSlot: String(i) },
  }));
  return { querySelectorAll: () => selects } as unknown as ParentNode;
}

const app = () => ({ render: vi.fn() });

const save = (ctx: Ctx, values: readonly string[]) =>
  saveMode(panel(values), ctx.character, ctx.facility.id, app(), ctx.deps);

const cardOf = (ctx: Ctx) =>
  studyCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

function holdCharm(actor: FakeActor, expiresAt: number | null = null): void {
  actor.addItem({
    name: "Museum Charm (Dhakaan)",
    type: "feat",
    flags: {
      [M]: {
        restItem: {
          kind: "charm",
          key: "museumDhakaan",
          facilityId: null,
          expiresAt,
        },
      },
    },
  });
}

describe("the Museum's treasures as a room mode", () => {
  it("offers the five origins in one place, two when Vast", async () => {
    // Arrange
    const roomy = await setup();
    const vast = await setup({ size: "vast" });

    // Act
    const one = modeCard(
      roomy.real,
      roomy.character,
      roomy.bastion,
      roomy.deps,
    );
    const two = modeCard(vast.real, vast.character, vast.bastion, vast.deps);

    // Assert
    expect(one).toEqual({
      kind: "origins",
      chosen: [],
      options: FIVE,
      slots: 1,
      canChange: true,
      fixed: 0,
    });
    expect(two?.slots).toBe(2);
  });

  it("saves the owner's pick once confirmed, then keeps it", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    await save(ctx, ["khyber"]);
    await save(ctx, ["dhakaan"]);
    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

    // Assert
    expect(ctx.facility.getFlag(M, "origins")).toEqual(["khyber"]);
    expect(ctx.deps.confirm).toHaveBeenCalledOnce();
    expect(card).toMatchObject({ chosen: ["khyber"], canChange: false });
  });

  it("lets the owner add the second treasure of a Vast Museum", async () => {
    // Arrange
    const ctx = await setup({ size: "vast" });
    await ctx.facility.setFlag(M, "origins", ["khyber"]);

    // Act
    await save(ctx, ["khyber", "khyber"]);
    const same = ctx.facility.getFlag(M, "origins");
    await save(ctx, ["khyber", "xendrik"]);

    // Assert
    expect(same).toEqual(["khyber"]);
    expect(ctx.facility.getFlag(M, "origins")).toEqual(["khyber", "xendrik"]);
  });

  it("saves nothing when the owner cancels; a GM changes it at once", async () => {
    // Arrange
    const owner = await setup({ confirm: false });
    const gm = await setup({ gm: true });
    await gm.facility.setFlag(M, "origins", ["khyber"]);

    // Act
    await save(owner, ["khyber"]);
    await save(gm, ["ashtakala"]);

    // Assert
    expect(owner.facility.getFlag(M, "origins")).toBeUndefined();
    expect(gm.facility.getFlag(M, "origins")).toEqual(["ashtakala"]);
    expect(gm.deps.confirm).not.toHaveBeenCalled();
  });

  it("names the origins and shows the hint once one is chosen", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.setFlag(M, "origins", ["xendrik"]);
    const card = modeCard(ctx.real, ctx.character, ctx.bastion, ctx.deps);

    // Act
    const html = modeHtml(
      { id: "m1", name: "Museum", ...(card ? { modes: card } : {}) },
      l,
    );

    // Assert
    expect(html).toContain("originsHint");
    expect(html).toContain(`${M}.museum.origin.xendrik`);
  });
});

describe("Study and Stop on the Museum's card", () => {
  it("offers Study of each treasure to an owner at the bastion, and Stop while it runs", async () => {
    // Arrange
    const ctx = await setup({ size: "vast" });
    await ctx.facility.setFlag(M, "origins", ["khyber", "dhakaan"]);

    // Act
    const idle = cardOf(ctx);
    await ctx.bastion.setFlag(M, "study", {
      facilityId: ctx.facility.id,
      origin: "dhakaan",
      days: 3,
      startedAt: 1,
    });
    const going = cardOf(ctx);

    // Assert
    expect(idle).toEqual({
      canStudy: ["khyber", "dhakaan"],
      canStop: false,
      held: false,
    });
    expect(going).toEqual({
      origin: "dhakaan",
      days: 3,
      canStudy: [],
      canStop: true,
      held: false,
    });
  });

  it("offers no Study while the owner is away, holds a Museum charm, or before a treasure is chosen", async () => {
    // Arrange
    const away = await setup();
    await away.facility.setFlag(M, "origins", ["khyber"]);
    await away.bastion.setFlag(M, "presence", { away: true });
    const held = await setup();
    await held.facility.setFlag(M, "origins", ["khyber"]);
    holdCharm(held.character);
    const ended = await setup();
    await ended.facility.setFlag(M, "origins", ["khyber"]);
    holdCharm(ended.character, 500);
    const none = await setup();

    // Act / Assert
    expect(cardOf(away)?.canStudy).toEqual([]);
    expect(cardOf(held)).toEqual({ canStudy: [], canStop: false, held: true });
    expect(cardOf(ended)?.canStudy).toEqual(["khyber"]);
    expect(cardOf(none)?.canStudy).toEqual([]);
  });

  it("offers Study when the studied Museum is gone, and when the owner's Museum charm is spent", async () => {
    // Arrange
    const gone = await setup();
    await gone.facility.setFlag(M, "origins", ["khyber"]);
    await gone.bastion.setFlag(M, "study", {
      facilityId: "deletedMuseum1",
      origin: "dhakaan",
      days: 7,
      startedAt: 1,
    });
    const spent = await setup();
    await spent.facility.setFlag(M, "origins", ["khyber"]);
    holdCharm(spent.character);
    await spent.character.items.all
      .at(-1)
      ?.update({ system: { uses: { max: "1", spent: 1 } } });

    // Act / Assert
    expect(cardOf(gone)).toEqual({
      canStudy: ["khyber"],
      canStop: false,
      held: false,
    });
    expect(studyLineHtml(gone.character, gone.bastion, l)).toBe("");
    expect(cardOf(spent)).toEqual({
      canStudy: ["khyber"],
      canStop: false,
      held: false,
    });
  });

  it("lets a GM start a study for an owner who is away", async () => {
    const gm = await setup({ gm: true });
    await gm.facility.setFlag(M, "origins", ["khyber"]);
    await gm.bastion.setFlag(M, "presence", { away: true });
    expect(cardOf(gm)?.canStudy).toEqual(["khyber"]);
  });

  it("gives other rooms nothing, and the card a field only for a Museum", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.update({ "system.identifier": "kundarak-vault" });

    // Act / Assert
    expect(cardOf(ctx)).toBeUndefined();
    expect(studyField(ctx.real, ctx.character, ctx.bastion, ctx.deps)).toEqual(
      {},
    );
  });

  it("draws a Study button per treasure, the days, the wait for the rest, and Stop", () => {
    // Arrange
    const room = { id: "m1", name: "Museum" };

    // Act
    const idle = studyHtml(
      {
        ...room,
        study: { canStudy: ["khyber", "dhakaan"], canStop: false, held: false },
      },
      l,
    );
    const going = studyHtml(
      {
        ...room,
        study: {
          origin: "khyber",
          days: 3,
          canStudy: [],
          canStop: true,
          held: false,
        },
      },
      l,
    );
    const ready = studyHtml(
      {
        ...room,
        study: {
          origin: "khyber",
          days: 7,
          canStudy: [],
          canStop: true,
          held: false,
        },
      },
      l,
    );
    const held = studyHtml(
      { ...room, study: { canStudy: [], canStop: false, held: true } },
      l,
    );

    // Assert
    expect(idle).toContain('data-ib-room-study="m1" data-ib-origin="khyber"');
    expect(idle).toContain('data-ib-room-study="m1" data-ib-origin="dhakaan"');
    expect(going).toContain(`<p class="ib-note">${M}.museum.days`);
    expect(going).toContain("&quot;days&quot;:&quot;3&quot;");
    expect(going).toContain(
      '<button type="button" class="ib-btn" data-ib-room-study="m1">',
    );
    expect(ready).toContain(`<p class="ib-note">${M}.museum.ready`);
    expect(held).toContain(`${M}.museum.outcome.held`);
    expect(held).not.toContain("<button");
    expect(studyHtml(room, l)).toBe("");
  });
});

describe("studyLineHtml", () => {
  it("says on the Overview which treasure is studied where, its days, or that its charm waits", async () => {
    // Arrange
    const ctx = await setup();
    const at = (days: number) =>
      ctx.bastion.setFlag(M, "study", {
        facilityId: ctx.facility.id,
        origin: "khyber",
        days,
        startedAt: 1,
      });

    // Act
    const none = studyLineHtml(ctx.character, ctx.bastion, l);
    await at(4);
    const going = studyLineHtml(ctx.character, ctx.bastion, l);
    await at(7);
    const ready = studyLineHtml(ctx.character, ctx.bastion, l);

    // Assert
    expect(none).toBe("");
    expect(going).toBe(
      `<section class="ib-card"><p>${M}.museum.overview.days{&quot;origin&quot;:&quot;${M}.museum.origin.khyber&quot;,&quot;room&quot;:&quot;Smithy&quot;,&quot;days&quot;:&quot;4&quot;}</p></section>`,
    );
    expect(ready).toContain(`${M}.museum.overview.ready`);
  });
});

describe("askStudy", () => {
  function deps(answer: unknown = { ok: true, value: "studying" }) {
    const world = fakeWorld();
    return {
      world,
      port: world.port,
      askGm: vi.fn(() => Promise.resolve(answer as never)),
    };
  }

  it("asks the GM's client to start a study of a treasure, or to stop it", async () => {
    // Arrange
    const d = deps();
    const hero = { uuid: "Actor.hero" } as never;

    // Act
    await askStudy(hero, "m1", "khyber", d);
    await askStudy(hero, "m1", undefined, d);

    // Assert
    expect(d.askGm).toHaveBeenNthCalledWith(1, "benefitAction", {
      characterUuid: "Actor.hero",
      action: "study",
      facilityId: "m1",
      origin: "khyber",
    });
    expect(d.askGm).toHaveBeenNthCalledWith(2, "benefitAction", {
      characterUuid: "Actor.hero",
      action: "endStudy",
      facilityId: "m1",
    });
    expect(d.world.notices.at(0)).toEqual({
      level: "info",
      message: `${M}.museum.outcome.studying`,
    });
  });

  it("asks nothing for an origin it doesn't know", async () => {
    const d = deps();
    await askStudy({ uuid: "Actor.hero" } as never, "m1", "fernia", d);
    expect(d.askGm).not.toHaveBeenCalled();
  });
});
