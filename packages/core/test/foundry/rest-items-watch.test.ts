import { describe, expect, it, vi } from "vitest";
import { SECONDS_PER_DAY } from "../../src/domain/time.ts";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import { giveCharm, giveTheaterDie } from "../../src/foundry/rest-items.ts";
import { installRestItemWatch } from "../../src/foundry/rest-items-watch.ts";
import { FakeActor, fakeWorld } from "../fakes.ts";

type Listener = (...args: unknown[]) => unknown;

function watch() {
  const world = fakeWorld();
  const listeners = new Map<string, Listener[]>();
  const services = vi.fn<LoadServices>(() => Promise.resolve(gmServices));
  const onError = vi.fn();
  const waiting: (() => void)[] = [];
  const hero = new FakeActor({ name: "Hero" });
  world.actors.push(hero);
  const install = () => {
    installRestItemWatch({
      hooks: {
        on: (hook, fn) => {
          listeners.set(hook, [...(listeners.get(hook) ?? []), fn as Listener]);
          return 1;
        },
      },
      port: world.port,
      services,
      messages: () => [],
      onError,
      later: (fn) => waiting.push(fn),
    });
  };
  const call = (hook: string, ...args: unknown[]) => {
    for (const fn of listeners.get(hook) ?? []) fn(...args);
  };
  const runLater = () => {
    for (const fn of waiting.splice(0)) fn();
  };
  return { world, hero, services, onError, install, call, runLater };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const deps = (ctx: ReturnType<typeof watch>) => ({
  port: ctx.world.port,
  picks: {},
});

describe("installRestItemWatch", () => {
  it("removes a charm a while after its last use is spent", async () => {
    // Arrange
    const ctx = watch();
    const charm = await giveCharm(ctx.hero, "sanctum", "f1", deps(ctx));
    ctx.install();
    await flush();

    // Act
    await charm?.update({ system: { uses: { spent: 1 } } });
    ctx.call("updateItem", charm, { system: { uses: { spent: 1 } } });
    const before = ctx.hero.items.all.length;
    ctx.runLater();
    await flush();

    // Assert
    expect(before).toBe(1);
    expect(ctx.hero.items.all).toHaveLength(0);
    expect(ctx.onError).not.toHaveBeenCalled();
  });

  it("keeps a charm with uses left, and leaves other items alone", async () => {
    const ctx = watch();
    const charm = await giveCharm(ctx.hero, "darkvision", null, deps(ctx));
    const other = ctx.hero.addItem({
      type: "feat",
      system: { uses: { max: "1", spent: 1 } },
    });
    ctx.install();
    await charm?.update({ system: { uses: { spent: 1 } } });
    ctx.call("updateItem", charm, { system: { uses: { spent: 1 } } });
    ctx.call("updateItem", other, { system: { uses: { spent: 1 } } });
    ctx.runLater();
    await flush();
    expect(ctx.hero.items.all).toHaveLength(2);
  });

  it("removes expired charms and spent dice when time passes, on the active GM only", async () => {
    // Arrange
    const ctx = watch();
    ctx.install();
    await giveCharm(ctx.hero, "arcaneStudy", "f1", deps(ctx));
    await giveCharm(ctx.hero, "heroism", null, deps(ctx));
    await giveTheaterDie(ctx.hero, 6, ctx.world.port);
    const die = ctx.hero.items.all[2];
    await die?.update({ system: { uses: { spent: 1 } } });
    ctx.world.time += 8 * SECONDS_PER_DAY;

    // Act
    ctx.world.gm = false;
    ctx.call("updateWorldTime", ctx.world.time, 8 * SECONDS_PER_DAY);
    await flush();
    const asPlayer = ctx.hero.items.all.length;
    ctx.world.gm = true;
    ctx.call("updateWorldTime", ctx.world.time, 8 * SECONDS_PER_DAY);
    await flush();

    // Assert
    expect(asPlayer).toBe(3);
    expect(ctx.hero.items.all.map((i) => i.name)).toEqual([
      "immersive-bastions.rests.charm.heroism.name",
    ]);
  });

  it("loads nothing while nobody holds a charm or die", async () => {
    const ctx = watch();
    ctx.install();
    ctx.call("updateWorldTime", ctx.world.time, 60);
    await flush();
    expect(ctx.services).not.toHaveBeenCalled();
  });

  it("sweeps once when it starts on the active GM", async () => {
    const ctx = watch();
    await giveCharm(ctx.hero, "observatory", "f1", deps(ctx));
    ctx.world.time += 8 * SECONDS_PER_DAY;
    ctx.install();
    await flush();
    expect(ctx.hero.items.all).toHaveLength(0);
  });
});
