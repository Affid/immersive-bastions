import { describe, expect, it, vi } from "vitest";
import { createActions, type ActionDeps } from "../../src/foundry/actions.ts";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  REVERT_ACTION,
  revertAction,
  revertResult,
  revertUi,
  type RevertEnv,
} from "../../src/foundry/turn-undo-wiring.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

async function setup() {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  world.documents.set(character.uuid, character);
  await ensureStorage(world, character);
  const askGm = vi.fn((_a: string, _p: unknown) =>
    Promise.resolve<GmAnswer>({ ok: false, code: "missing" }),
  );
  const env: RevertEnv = {
    port: world.port,
    gmState: memoryGmState(),
    messages: () => [],
    services: vi.fn<LoadServices>(() => Promise.resolve(gmServices)),
    recipients: () => [],
    canUserManage: () => true,
    askGm,
    onError: vi.fn(),
  };
  return { world, character, env, askGm };
}

describe("the undo request", () => {
  it("refuses players and runs a GM's in the character's queue", async () => {
    // Arrange
    const { character, env } = await setup();
    const action = revertAction(env, () => false);
    const payload = { characterUuid: character.uuid };

    // Act
    const player = action(payload, { id: "p1", isGM: false });
    const gm = action(payload, { id: "gm1", isGM: true });
    const bad = action({ characterUuid: 3 }, { id: "gm1", isGM: true });

    // Assert
    expect(player).toEqual({ ok: false, code: "forbidden" });
    expect(bad).toEqual({ ok: false, code: "malformed" });
    expect("key" in gm && gm.key).toBe(character.uuid);
    const answer = "run" in gm ? await gm.run() : undefined;
    expect(answer).toEqual({ ok: false, code: "missing" });
  });

  it("asks the active GM with the turn the GM saw", async () => {
    // Arrange
    const { character, env, askGm } = await setup();
    const ui = revertUi(env, () => false);

    // Act
    await ui.undo(character.uuid, 4);
    await ui.undo(character.uuid);
    const available = await ui.available();
    const preview = await ui.preview();

    // Assert
    expect(askGm).toHaveBeenNthCalledWith(1, REVERT_ACTION, {
      characterUuid: character.uuid,
      turn: 4,
    });
    expect(askGm).toHaveBeenNthCalledWith(2, REVERT_ACTION, {
      characterUuid: character.uuid,
    });
    expect(available).toBe(false);
    expect(preview).toEqual([]);
  });

  it("answers macros in one word", () => {
    expect(revertResult({ ok: false, code: "busy" })).toBe("busy");
    expect(revertResult({ ok: true, value: { result: "reverted" } })).toBe(
      "reverted",
    );
    expect(revertResult({ ok: true, value: null })).toBe("failed");
  });
});

describe("api.bastion.revert", () => {
  it("is a GM's, for a character, through the request", async () => {
    // Arrange
    const { world, character } = await setup();
    const revert = vi.fn(() => Promise.resolve("reverted"));
    let gm = true;
    const actions = createActions(
      () =>
        ({
          port: world.port,
          isGM: () => gm,
          revert,
        }) as unknown as ActionDeps,
    );

    // Act
    const done = await actions.revert(character.uuid);
    const nobody = await actions.revert("Actor.none");
    gm = false;
    const player = await actions.revert(character.uuid);

    // Assert
    expect(done).toBe("reverted");
    expect(nobody).toBe("no-character");
    expect(player).toBe("forbidden");
    expect(revert).toHaveBeenCalledTimes(1);
  });
});
