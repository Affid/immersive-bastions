import { describe, expect, it, vi } from "vitest";
import type { GmServices } from "../../src/foundry/gm-services.ts";
import { installFolderWatch } from "../../src/foundry/folder-watch.ts";
import { characterWithFacility, FakeActor, fakeWorld } from "../fakes.ts";

type Listener = (...args: unknown[]) => unknown;

const M = "immersive-bastions";

function watch() {
  const world = fakeWorld();
  const listeners = new Map<string, Listener[]>();
  const fileCharacter = vi.fn(() => Promise.resolve(1));
  const renameFolder = vi.fn(() => Promise.resolve());
  const services = vi.fn(() =>
    Promise.resolve({ fileCharacter, renameFolder } as unknown as GmServices),
  );
  const onError = vi.fn();
  installFolderWatch({
    hooks: {
      on: (hook, fn) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn as Listener]);
        return 1;
      },
    },
    port: world.port,
    services,
    onError,
  });
  const call = (hook: string, ...args: unknown[]) => {
    for (const fn of listeners.get(hook) ?? []) fn(...args);
  };
  return { world, services, fileCharacter, renameFolder, onError, call };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function hirelingOf(character: FakeActor): FakeActor {
  return new FakeActor({
    name: "Lio",
    type: "npc",
    flags: { [M]: { ownerUuid: character.uuid, role: "hireling" } },
  });
}

describe("installFolderWatch", () => {
  it("files an actor a GM's client made for a character", async () => {
    // Arrange
    const ctx = watch();
    const { character } = characterWithFacility(ctx.world);
    ctx.world.documents.set(character.uuid, character);

    // Act
    ctx.call("createActor", hirelingOf(character), {}, "gm1");
    await flush();

    // Assert
    expect(ctx.fileCharacter).toHaveBeenCalledWith(character, ctx.world.port);
    expect(ctx.onError).not.toHaveBeenCalled();
  });

  it("leaves actors a player made, others' clients and actors of no bastion", async () => {
    // Arrange
    const ctx = watch();
    const { character } = characterWithFacility(ctx.world);
    ctx.world.documents.set(character.uuid, character);

    // Act
    ctx.call("createActor", hirelingOf(character), {}, "player1");
    ctx.call("createActor", new FakeActor({ type: "npc" }), {}, "gm1");
    ctx.call(
      "createActor",
      new FakeActor({
        type: "npc",
        flags: { [M]: { ownerUuid: "Actor.gone" } },
      }),
      {},
      "gm1",
    );
    ctx.world.gm = false;
    ctx.call("createActor", hirelingOf(character), {}, "gm1");
    await flush();

    // Assert
    expect(ctx.services).not.toHaveBeenCalled();
  });

  it("renames the character's folder when the character is renamed", async () => {
    const ctx = watch();
    const { character } = characterWithFacility(ctx.world);

    ctx.call("updateActor", character, { name: "Seren Vale" }, {}, "player1");
    ctx.call("updateActor", character, { img: "x.webp" }, {}, "player1");
    ctx.call("updateActor", new FakeActor({ type: "npc" }), { name: "B" });
    await flush();

    expect(ctx.renameFolder).toHaveBeenCalledTimes(1);
    expect(ctx.renameFolder).toHaveBeenCalledWith(character, ctx.world.port);
  });

  it("reports a chunk that fails to load", async () => {
    const ctx = watch();
    const { character } = characterWithFacility(ctx.world);
    ctx.services.mockRejectedValueOnce(new Error("offline"));

    ctx.call("updateActor", character, { name: "Seren Vale" }, {}, "gm1");
    await flush();

    expect(ctx.onError).toHaveBeenCalledTimes(1);
  });
});
