import { describe, expect, it, vi } from "vitest";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  installRestHook,
  REST_ACTION,
  restAction,
} from "../../src/foundry/rest-wiring.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeActor,
} from "../fakes.ts";

const M = "immersive-bastions";

describe("installRestHook", () => {
  async function setup(subtype = "arcaneStudy") {
    const world = fakeWorld();
    const { character } = characterWithFacility(world, subtype);
    await ensureStorage(world, character);
    let hook: ((...args: unknown[]) => void) | undefined;
    let pre: ((...args: unknown[]) => void) | undefined;
    const askGm = vi.fn(() =>
      Promise.resolve({ ok: true as const, value: "rested" }),
    );
    installRestHook({
      hooks: {
        on: (name, fn) => {
          if (name === "dnd5e.restCompleted") hook = fn as typeof hook;
          if (name === "dnd5e.preRestCompleted") pre = fn as typeof pre;
          return 1;
        },
      },
      port: world.port,
      gmState: memoryGmState(),
      askGm,
      isOwner: () => true,
      onError: vi.fn(),
    });
    return {
      world,
      character,
      askGm,
      rest: (...a: unknown[]) => hook?.(...a),
      preRest: (...a: unknown[]) => pre?.(...a),
    };
  }

  it("asks the GM's client with the dialog's box and slot", async () => {
    const ctx = await setup();
    ctx.rest(
      ctx.character,
      { type: "short" },
      { [M]: { atBastion: true, slot: "2" } },
    );
    await Promise.resolve();
    expect(ctx.askGm).toHaveBeenCalledExactlyOnceWith(REST_ACTION, {
      characterUuid: ctx.character.uuid,
      action: "rest",
      kind: "short",
      atBastion: true,
      slot: 2,
    });
  });

  it("names the items the Artificer's Forge gave one more charge", async () => {
    // Arrange
    const ctx = await setup("workshop");
    const forge = ctx.character.items.all[0];
    if (forge) Object.assign(forge.system, { identifier: "artificers-forge" });
    const wand = ctx.character.addItem({
      name: "Wand",
      type: "consumable",
      system: { properties: ["mgc"], uses: { spent: 4, max: 7 } },
    });
    const result = {
      type: "long",
      updateItems: [{ _id: wand.id, system: { uses: { spent: 2 } } }],
    };
    const config = { [M]: { atBastion: true } };

    // Act
    ctx.preRest(ctx.character, result, config);
    ctx.rest(ctx.character, result, config);

    // Assert
    expect(result.updateItems[0]?.system.uses.spent).toBe(1);
    expect(ctx.askGm).toHaveBeenCalledExactlyOnceWith(REST_ACTION, {
      characterUuid: ctx.character.uuid,
      action: "rest",
      kind: "long",
      atBastion: true,
      slot: null,
      charged: [wand.id],
    });
  });

  it("asks nothing for a character with nothing to gain, or one the user doesn't own", async () => {
    const ctx = await setup("pub");
    ctx.rest(ctx.character, { type: "long" }, {});
    ctx.rest(new FakeActor({ type: "npc" }), { type: "long" }, {});
    expect(ctx.askGm).not.toHaveBeenCalled();
  });

  it("asks for a character with a rite on it, even without a bastion", async () => {
    const ctx = await setup("pub");
    const friend = new FakeActor({ type: "character" });
    Object.assign(friend, {
      effects: [
        {
          getFlag: (s: string, k: string) =>
            s === M && k === "rite" ? {} : undefined,
        },
      ],
    });
    ctx.rest(friend, { type: "long" }, undefined);
    expect(ctx.askGm).toHaveBeenCalledWith(REST_ACTION, {
      characterUuid: friend.uuid,
      action: "rest",
      kind: "long",
      atBastion: null,
      slot: null,
    });
  });

  it("tells the player when no GM is online", async () => {
    const ctx = await setup();
    ctx.askGm.mockResolvedValueOnce({ ok: false, code: "no-gm" } as never);
    ctx.rest(ctx.character, { type: "long" }, {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(ctx.world.notices).toEqual([
      { level: "warn", message: `${M}.rests.noGm` },
    ]);
  });
});

describe("restAction", () => {
  function setup() {
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "arcaneStudy");
    world.documents.set(character.uuid, character);
    const services = vi.fn<LoadServices>(() => Promise.resolve(gmServices));
    const action = restAction({
      port: world.port,
      services,
      recipients: () => [],
      gmState: memoryGmState(),
      settings: { register: vi.fn(), get: () => undefined },
      userOwns: (userId) => userId === "player1",
    });
    return { world, character, action };
  }

  it("runs a rest for an owner of a character without needing a bastion", async () => {
    const ctx = setup();
    const prepared = ctx.action(
      {
        characterUuid: ctx.character.uuid,
        action: "rest",
        kind: "long",
        atBastion: true,
        slot: null,
      },
      { id: "player1", isGM: false },
    );
    expect("run" in prepared && prepared.key).toBe(ctx.character.uuid);
    if (!("run" in prepared)) throw new Error("refused");
    expect(await prepared.run()).toEqual({ ok: true, value: "rested" });
  });

  it("refuses a stranger, a broken payload or a missing character", () => {
    const ctx = setup();
    const rest = {
      characterUuid: ctx.character.uuid,
      action: "rest",
      kind: "long",
      atBastion: null,
      slot: null,
    };
    expect(ctx.action(rest, { id: "player2", isGM: false })).toEqual({
      ok: false,
      code: "forbidden",
    });
    expect(ctx.action({ action: "nap" }, { id: "gm1", isGM: true })).toEqual({
      ok: false,
      code: "malformed",
    });
    expect(
      ctx.action(
        { ...rest, characterUuid: "Actor.gone1" },
        { id: "gm1", isGM: true },
      ),
    ).toEqual({ ok: false, code: "missing" });
  });
});
