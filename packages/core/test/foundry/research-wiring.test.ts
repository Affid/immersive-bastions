import { describe, expect, it, vi } from "vitest";
import {
  gmResearchCard,
  gmResearchWire,
  researchAction,
} from "../../src/foundry/research-wiring.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

async function setup() {
  const world = fakeWorld();
  const { character } = characterWithFacility(world, "library");
  world.documents.set(character.uuid, character);
  await ensureStorage(world, character);
  const answerResearch = vi.fn(() =>
    Promise.resolve({ ok: true as const, value: "answered" }),
  );
  const action = researchAction({
    port: world.port,
    userOwns: () => true,
    services: (() => Promise.resolve({ answerResearch })) as never,
    recipients: () => ["gm1"],
  });
  return { character, action, answerResearch };
}

describe("researchAction", () => {
  it("queues a GM's answer under the character and runs it in the GM's chunk", async () => {
    // Arrange
    const ctx = await setup();
    const raw = { characterUuid: ctx.character.uuid, requestId: "r1" };

    // Act
    const prepared = ctx.action(raw, { id: "gm1", isGM: true });

    // Assert
    expect(prepared).toMatchObject({ key: ctx.character.uuid });
    const result = "run" in prepared ? await prepared.run() : prepared;
    expect(result).toEqual({ ok: true, value: "answered" });
    expect(ctx.answerResearch).toHaveBeenCalledWith(
      expect.objectContaining({ character: ctx.character }),
      raw,
      { id: "gm1", isGM: true },
      expect.anything(),
    );
  });

  it("refuses players and unknown characters", async () => {
    const ctx = await setup();
    expect(
      ctx.action(
        { characterUuid: ctx.character.uuid },
        { id: "p1", isGM: false },
      ),
    ).toEqual({ ok: false, code: "forbidden" });
    expect(
      ctx.action({ characterUuid: "Actor.none" }, { id: "gm1", isGM: true }),
    ).toEqual({ ok: false, code: "missing" });
  });
});

describe("the GM's research buttons from the GM's chunk", () => {
  function env(gm: boolean) {
    const world = fakeWorld();
    const wire = vi.fn();
    const card = vi.fn();
    const deps = {
      port: world.port,
      isGM: () => gm,
      askGm: vi.fn(),
      onError: vi.fn(),
      services: (() =>
        Promise.resolve({
          wireResearchButtons: wire,
          researchCardButtons: card,
        })) as never,
    };
    return { world, deps, wire, card };
  }
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("wires and draws for a GM", async () => {
    // Arrange
    const ctx = env(true);
    const root = {} as ParentNode;
    const container = {} as Element;
    const { character } = characterWithFacility(ctx.world);

    // Act
    gmResearchWire(ctx.deps)(root);
    gmResearchCard(ctx.deps)(container, {} as never, character);
    await flush();

    // Assert
    expect(ctx.wire).toHaveBeenCalledWith(root, ctx.deps);
    expect(ctx.card).toHaveBeenCalledWith(container, {}, character, ctx.deps);
  });

  it("loads nothing for a player, or a card without a container", async () => {
    // Arrange
    const player = env(false);
    const gm = env(true);

    // Act
    gmResearchWire(player.deps)({} as ParentNode);
    gmResearchCard(player.deps)({} as Element, {} as never, undefined);
    gmResearchCard(gm.deps)(null, {} as never, undefined);
    await flush();

    // Assert
    expect(player.wire).not.toHaveBeenCalled();
    expect(player.card).not.toHaveBeenCalled();
    expect(gm.card).not.toHaveBeenCalled();
  });
});
