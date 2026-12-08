import { describe, expect, it, vi } from "vitest";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { refused, type GmAnswer } from "../../src/foundry/gm-request.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  askMaintain,
  askPresence,
  MAINTAIN_ACTION,
  maintainAction,
  maintainAndTell,
  PRESENCE_ACTION,
  presenceAction,
  type TurnActionDeps,
} from "../../src/foundry/gm-turns.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER: Caller = { id: "player1", isGM: false };
const STRANGER: Caller = { id: "player2", isGM: false };
const GM: Caller = { id: "gm1", isGM: true };

async function setup(changeOrders = false) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  const deps: TurnActionDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, changeOrders }),
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => true,
    canManage: () => false,
    canUserManage: () => true,
    recipients: () => [],
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    userOwns: (userId, actor) => actor.ownership[userId] === 3,
  };
  return { world, character, bastion, deps };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

function run(
  action: ReturnType<typeof maintainAction>,
  raw: unknown,
  caller: Caller,
): Promise<GmAnswer> {
  const prepared = action(raw, caller);
  return "run" in prepared ? prepared.run() : Promise.resolve(prepared);
}

describe("maintainAction", () => {
  it("queues Maintain and presence under the character", async () => {
    const { character, deps } = await setup();
    const raw = { characterUuid: character.uuid, patch: { away: true } };
    const maintained = maintainAction(deps)(raw, PLAYER);
    const moved = presenceAction(deps)(raw, PLAYER);
    expect("key" in maintained && maintained.key).toBe(character.uuid);
    expect("key" in moved && moved.key).toBe(character.uuid);
  });

  it("issues Maintain for the owner and rolls the event at once", async () => {
    const { character, bastion, deps } = await setup();
    const answer = await run(
      maintainAction(deps),
      { characterUuid: character.uuid },
      PLAYER,
    );
    expect(answer).toEqual({ ok: true, value: "maintained" });
    expect(bastion.getFlag(M, "turnRecord")).toMatchObject({
      mode: "maintain",
    });
    expect(deps.rollEvent).toHaveBeenCalledWith(character);
  });

  it("refuses a stranger and a malformed request", async () => {
    const { character, deps } = await setup();
    const action = maintainAction(deps);
    expect(
      await run(action, { characterUuid: character.uuid }, STRANGER),
    ).toEqual(refused("forbidden"));
    expect(await run(action, null, PLAYER)).toEqual(refused("malformed"));
  });
});

describe("taking Maintain back", () => {
  it("takes an open Maintain back for the owner", async () => {
    // Arrange
    const { character, bastion, deps } = await setup(true);
    const action = maintainAction(deps);
    await run(action, { characterUuid: character.uuid }, PLAYER);

    // Act
    const answer = await run(
      action,
      { characterUuid: character.uuid, back: true },
      PLAYER,
    );

    // Assert
    expect(answer).toEqual({ ok: true, value: "taken-back" });
    expect(bastion.getFlag(M, "turnRecord")).toMatchObject({
      mode: "undecided",
    });
    expect(deps.rollEvent).not.toHaveBeenCalled();
  });
});

describe("maintainAndTell", () => {
  it("asks first when Maintain can't be taken back, and stops on no", async () => {
    // Arrange
    const { character, deps } = await setup(false);
    const askGm = vi.fn(() => Promise.resolve({ ok: true as const }));
    const confirm = vi.fn(() => Promise.resolve(false));

    // Act
    await maintainAndTell(character, { ...deps, askGm, confirm });

    // Assert
    expect(confirm).toHaveBeenCalledWith(
      "immersive-bastions.turns.maintain.ask",
      "immersive-bastions.turns.maintain.asked",
    );
    expect(askGm).not.toHaveBeenCalled();
  });

  it("issues Maintain once the owner agrees", async () => {
    const { character, deps } = await setup(false);
    const askGm = vi.fn(() =>
      Promise.resolve({ ok: true as const, value: "maintained" }),
    );

    await maintainAndTell(character, {
      ...deps,
      askGm,
      confirm: () => Promise.resolve(true),
    });

    expect(askGm).toHaveBeenCalledOnce();
  });

  it("asks nothing while owners may change orders", async () => {
    const { character, deps } = await setup(true);
    const askGm = vi.fn(() =>
      Promise.resolve({ ok: true as const, value: "maintained-open" }),
    );
    const confirm = vi.fn(() => Promise.resolve(false));

    await maintainAndTell(character, { ...deps, askGm, confirm });

    expect(confirm).not.toHaveBeenCalled();
    expect(askGm).toHaveBeenCalledOnce();
  });
});

describe("presenceAction", () => {
  const patch = { away: true, canCommunicate: false };

  it("changes where the owner is", async () => {
    const { character, bastion, deps } = await setup();
    const answer = await run(
      presenceAction(deps),
      { characterUuid: character.uuid, patch },
      PLAYER,
    );
    expect(answer).toEqual({ ok: true, value: true });
    expect(bastion.getFlag(M, "presence")).toMatchObject(patch);
  });

  it("leaves out of commission to a GM", async () => {
    const ctx: Ctx = await setup();
    const raw = {
      characterUuid: ctx.character.uuid,
      patch: { outOfCommission: true },
    };
    expect(await run(presenceAction(ctx.deps), raw, PLAYER)).toEqual({
      ok: true,
      value: false,
    });
    expect(await run(presenceAction(ctx.deps), raw, GM)).toEqual({
      ok: true,
      value: true,
    });
  });

  it.each([
    ["no patch", {}],
    ["an unknown key", { patch: { walled: true } }],
    ["a value that isn't true or false", { patch: { away: "yes" } }],
  ])("refuses %s", async (_label, extra) => {
    const { character, deps } = await setup();
    expect(
      await run(
        presenceAction(deps),
        { characterUuid: character.uuid, ...extra },
        PLAYER,
      ),
    ).toEqual(refused("malformed"));
  });
});

describe("asking the GM's client", () => {
  it("returns Maintain's outcome, or the refusal", async () => {
    const { character } = await setup();
    const askGm = vi.fn((): Promise<GmAnswer> =>
      Promise.resolve({ ok: true, value: "maintained" }),
    );
    expect(await askMaintain(character, { askGm })).toBe("maintained");
    expect(askGm).toHaveBeenCalledWith(MAINTAIN_ACTION, {
      characterUuid: character.uuid,
    });
    const no = (): Promise<GmAnswer> => Promise.resolve(refused("no-gm"));
    expect(await askMaintain(character, { askGm: no })).toBe("no-gm");
    const odd = (): Promise<GmAnswer> => Promise.resolve({ ok: true });
    expect(await askMaintain(character, { askGm: odd })).toBe("failed");
  });

  it("says whether presence changed", async () => {
    const { character } = await setup();
    const askGm = vi.fn((): Promise<GmAnswer> =>
      Promise.resolve({ ok: true, value: true }),
    );
    expect(await askPresence(character, { away: true }, { askGm })).toBe(true);
    expect(askGm).toHaveBeenCalledWith(PRESENCE_ACTION, {
      characterUuid: character.uuid,
      patch: { away: true },
    });
    const no = (): Promise<GmAnswer> => Promise.resolve(refused("no-gm"));
    expect(await askPresence(character, {}, { askGm: no })).toBe(false);
  });
});
