import { describe, expect, it, vi } from "vitest";
import {
  askForSpell,
  spellFilters,
  type SpellAskDeps,
} from "../../src/foundry/circle-ask.ts";
import { refused, type GmAnswer } from "../../src/foundry/gm-request.ts";
import type { SpellList } from "../../src/foundry/live-spells.ts";
import { characterWithFacility, FakeItem, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const T = `${M}.circle`;
const CIRCLE = "circleRoom000001";

interface Options {
  readonly level?: number;
  readonly listed?: boolean;
  readonly materials?: object;
}

function setup(options: Options = {}) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  character.system.details = { level: options.level ?? 9 };
  const spell = new FakeItem({
    name: "Fireball",
    type: "spell",
    system: {
      level: 3,
      materials: options.materials ?? { value: "a ruby worth 150 gp" },
    },
  });
  world.documents.set(spell.uuid, spell);
  const list: SpellList = { has: () => true, identifiers: new Set() };
  const deps: SpellAskDeps = {
    port: world.port,
    onError: vi.fn(),
    askGm: vi.fn<SpellAskDeps["askGm"]>(() =>
      Promise.resolve({ ok: true, value: "cast" }),
    ),
    confirm: vi.fn(() => Promise.resolve(true)),
    browseItem: vi.fn<SpellAskDeps["browseItem"]>(() =>
      Promise.resolve(spell.uuid),
    ),
    wizardList: vi.fn(() =>
      Promise.resolve(options.listed === false ? undefined : list),
    ),
  };
  const app = { render: vi.fn(() => Promise.resolve()) };
  return { world, character, spell, deps, app };
}

type Ctx = ReturnType<typeof setup>;

const ask = (ctx: Ctx) => askForSpell(ctx.character, CIRCLE, ctx.app, ctx.deps);

describe("spellFilters", () => {
  it("locks the browser on spells up to the cap, on the Wizard list when there is one", () => {
    expect(spellFilters(4, true)).toEqual({
      filters: {
        locked: {
          documentClass: "Item",
          types: new Set(["spell"]),
          exclusive: true,
          additional: {
            level: { min: 0, max: 4 },
            spelllist: { "class:wizard": 1 },
          },
        },
      },
    });
    expect(spellFilters(8, false)).toEqual({
      filters: {
        locked: {
          documentClass: "Item",
          types: new Set(["spell"]),
          exclusive: true,
          additional: { level: { min: 0, max: 8 } },
        },
      },
    });
  });
});

describe("askForSpell", () => {
  it("opens the browser on the owner's cap and the Wizard list", async () => {
    const low = setup();
    const high = setup({ level: 17, listed: false });

    await ask(low);
    await ask(high);

    expect(low.deps.browseItem).toHaveBeenCalledWith(spellFilters(4, true));
    expect(high.deps.browseItem).toHaveBeenCalledWith(spellFilters(8, false));
  });

  it("does nothing more when the browser is closed without a pick", async () => {
    const ctx = setup();
    vi.mocked(ctx.deps.browseItem).mockResolvedValueOnce(null);

    await ask(ctx);

    expect(ctx.deps.confirm).not.toHaveBeenCalled();
    expect(ctx.deps.askGm).not.toHaveBeenCalled();
  });

  it("warns when the pick can't be read", async () => {
    const ctx = setup();
    vi.mocked(ctx.deps.browseItem).mockResolvedValueOnce("Item.gone");

    await ask(ctx);

    expect(ctx.world.notices).toEqual([
      { level: "warn", message: `${T}.outcome.not-spell` },
    ]);
    expect(ctx.deps.askGm).not.toHaveBeenCalled();
  });

  it("asks nothing when the confirmation is declined", async () => {
    const ctx = setup();
    vi.mocked(ctx.deps.confirm).mockResolvedValueOnce(false);

    await ask(ctx);

    expect(ctx.deps.askGm).not.toHaveBeenCalled();
    expect(ctx.app.render).not.toHaveBeenCalled();
  });

  it("confirms the cost, asks the GM's client, then tells the outcome", async () => {
    // Arrange
    const ctx = setup();

    // Act
    await ask(ctx);

    // Assert
    expect(ctx.deps.confirm).toHaveBeenCalledWith(
      `${T}.ask.title`,
      `${T}.ask.paid ${JSON.stringify({ spell: "Fireball", level: "3", gold: "150", owner: "Hero" })}`,
    );
    expect(ctx.deps.askGm).toHaveBeenCalledWith("circleCast", {
      characterUuid: ctx.character.uuid,
      facilityId: CIRCLE,
      spellUuid: ctx.spell.uuid,
    });
    expect(ctx.world.notices).toEqual([
      { level: "info", message: `${T}.outcome.cast` },
    ]);
    expect(ctx.app.render).toHaveBeenCalledTimes(1);
  });

  it("says when the spell needs no costly components", async () => {
    const ctx = setup({ materials: { value: "a feather" } });

    await ask(ctx);

    expect(ctx.deps.confirm).toHaveBeenCalledWith(
      `${T}.ask.title`,
      `${T}.ask.free ${JSON.stringify({ spell: "Fireball", level: "3" })}`,
    );
  });

  it("tells a refusal in plain words", async () => {
    const ctx = setup();
    vi.mocked(ctx.deps.askGm).mockResolvedValueOnce(refused("forbidden"));

    await ask(ctx);

    expect(ctx.world.notices).toEqual([
      {
        level: "warn",
        message: `${M}.gm.refused.forbidden ${JSON.stringify({ facility: "" })}`,
      },
    ]);
  });

  it("ignores a second click while an ask runs", async () => {
    // Arrange: the GM's client hasn't answered yet
    const ctx = setup();
    let answer = (_value: GmAnswer): void => undefined;
    vi.mocked(ctx.deps.askGm).mockReturnValueOnce(
      new Promise<GmAnswer>((resolve) => {
        answer = resolve;
      }),
    );

    // Act
    const first = ask(ctx);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await ask(ctx);
    answer({ ok: true, value: "cast" });
    await first;
    await ask(ctx);

    // Assert
    expect(ctx.deps.browseItem).toHaveBeenCalledTimes(2);
    expect(ctx.deps.askGm).toHaveBeenCalledTimes(2);
  });
});
