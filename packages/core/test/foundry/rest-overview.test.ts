import { describe, expect, it, vi } from "vitest";
import { giveCharm, giveTheaterDie } from "../../src/foundry/rest-items.ts";
import { waitingRestChoices } from "../../src/foundry/rest-read.ts";
import {
  restNoteKey,
  restPanelHtml,
  wireRestButtons,
} from "../../src/foundry/rest-overview.ts";
import { SECONDS_PER_DAY } from "../../src/domain/time.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

async function setup(owner = true) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world, "observatory");
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, "gifts", {
    g1: { id: "g1", facilityId: "f1", room: "Observatory", turn: 2 },
  });
  await bastion.setFlag(M, "theater", {
    t1: { id: "t1", facilityId: "f2", room: "Theater", turn: 1 },
  });
  const deps = {
    port: world.port,
    isGM: () => false,
    canManage: () => owner,
  };
  return { world, character, bastion, deps };
}

describe("waitingRestChoices", () => {
  it("lists the Observatory's and the Theater's choices, oldest first", async () => {
    const ctx = await setup();
    expect(
      waitingRestChoices(ctx.bastion).map((c) => [c.kind, c.choice.id]),
    ).toEqual([
      ["theater", "t1"],
      ["gift", "g1"],
    ]);
  });
});

describe("restPanelHtml", () => {
  it("lists the waiting choices with buttons for the owner, and the charms and dice held", async () => {
    // Arrange
    const ctx = await setup();
    await giveCharm(ctx.character, "observatory", "f1", {
      port: ctx.world.port,
      picks: {},
    });
    await giveTheaterDie(ctx.character, 8, ctx.world.port);

    // Act
    const html = restPanelHtml(
      ctx.character,
      ctx.bastion,
      ctx.deps,
      l,
    ).replaceAll("&quot;", '"');

    // Assert
    expect(html).toContain(
      `<section class="ib-card"><h3 class="ib-card-title">${M}.rests.panel.waiting</h3>`,
    );
    expect(html).toContain(`${M}.rests.panel.gift{"room":"Observatory"}`);
    expect(html).toContain(`${M}.rests.panel.theater{"room":"Theater"}`);
    expect(html).toContain(
      'class="ib-btn ib-primary" data-ib-rest="gift" data-ib-choice="g1"',
    );
    expect(html).toContain('data-ib-rest="theater" data-ib-choice="t1"');
    expect(html).toContain(
      `${M}.rests.panel.charmDays{"name":"${M}.rests.charm.observatory.name","days":"7"}`,
    );
    expect(html).toContain(`${M}.rests.theaterDie.name`);
  });

  it("shows no buttons to someone who can't answer, and nothing when nothing waits", async () => {
    const ctx = await setup(false);
    expect(
      restPanelHtml(ctx.character, ctx.bastion, ctx.deps, l),
    ).not.toContain("data-ib-rest=");
    await ctx.bastion.unsetFlag(M, "gifts");
    await ctx.bastion.unsetFlag(M, "theater");
    expect(restPanelHtml(ctx.character, ctx.bastion, ctx.deps, l)).toBe("");
  });

  it("says a charm with no end lasts until used", async () => {
    // Arrange
    const ctx = await setup();
    ctx.character.addItem({
      name: "Manifest Charm (Fernia)",
      type: "feat",
      flags: {
        [M]: {
          restItem: {
            kind: "charm",
            key: "manifestFernia",
            facilityId: null,
            expiresAt: null,
          },
        },
      },
    });

    // Act
    const html = restPanelHtml(ctx.character, ctx.bastion, ctx.deps, l);

    // Assert
    expect(html.replaceAll("&quot;", '"')).toContain(
      `${M}.rests.panel.charmUntilUsed{"name":"Manifest Charm (Fernia)"}`,
    );
  });

  it("counts a charm's days down", async () => {
    const ctx = await setup();
    await giveCharm(ctx.character, "sanctum", "f1", {
      port: ctx.world.port,
      picks: {},
    });
    ctx.world.time += 2.5 * SECONDS_PER_DAY;
    expect(restPanelHtml(ctx.character, ctx.bastion, ctx.deps, l)).toContain(
      "&quot;days&quot;:&quot;5&quot;",
    );
  });
});

describe("wireRestButtons", () => {
  it("answers a choice from its button", () => {
    const listeners: (() => void)[] = [];
    const button = {
      dataset: { ibRest: "theater", ibChoice: "t1", ibCharacter: "Actor.c1" },
      addEventListener: (_name: string, fn: () => void) => listeners.push(fn),
    };
    const choose = vi.fn(() => Promise.resolve());
    const deps = { onError: vi.fn() };
    wireRestButtons(
      { querySelectorAll: () => [button] } as unknown as ParentNode,
      deps as never,
      choose,
    );
    listeners[0]?.();
    expect(choose).toHaveBeenCalledWith("theater", "Actor.c1", "t1", deps);
  });

  it("asks once when a button is pressed twice", () => {
    // Arrange
    const listeners: (() => void)[] = [];
    const button = {
      disabled: false,
      dataset: { ibRest: "gift", ibChoice: "g1", ibCharacter: "Actor.c1" },
      addEventListener: (_name: string, fn: () => void) => listeners.push(fn),
    };
    const choose = vi.fn(() => new Promise<void>(() => undefined));
    wireRestButtons(
      { querySelectorAll: () => [button] } as unknown as ParentNode,
      { onError: vi.fn() } as never,
      choose,
    );

    // Act
    listeners[0]?.();
    listeners[0]?.();

    // Assert
    expect(choose).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
  });
});

describe("restNoteKey", () => {
  it("names what each room gives on rests", () => {
    expect(restNoteKey("arcaneStudy")).toBe(`${M}.rests.room.arcaneStudy`);
    expect(restNoteKey("theater")).toBe(`${M}.rests.room.theater`);
    expect(restNoteKey("pub")).toBeUndefined();
    expect(restNoteKey("zhentarim-travel-station")).toBe(
      `${M}.rests.room.zhentarim-travel-station`,
    );
    expect(restNoteKey("lords-alliance-noble-residence")).toBe(
      `${M}.rests.room.lords-alliance-noble-residence`,
    );
  });

  it("names the Artificer's Forge's extra charge", () => {
    expect(restNoteKey("artificers-forge")).toBe(
      `${M}.rests.room.artificers-forge`,
    );
  });
});
