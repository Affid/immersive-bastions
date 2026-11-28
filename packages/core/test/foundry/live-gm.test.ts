import { afterEach, describe, expect, it, vi } from "vitest";
import { QUERY_NAME, refused } from "../../src/foundry/gm-request.ts";
import { liveGmChannel } from "../../src/foundry/live-gm.ts";
import { createSerializer, type Serializer } from "../../src/foundry/serial.ts";

type Handler = (data: unknown, context: unknown) => Promise<unknown>;

function stubFoundry(activeGM: object | null, can = true) {
  const queries: Record<string, Handler> = {};
  vi.stubGlobal("CONFIG", { queries });
  vi.stubGlobal("game", {
    user: { id: "gm1", isGM: true, can: () => can },
    users: { activeGM },
  });
  return queries;
}

const echo = {
  echo: (payload: unknown, caller: { id: string }) => ({
    key: "k",
    run: () =>
      Promise.resolve({ ok: true as const, value: [payload, caller.id] }),
  }),
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("liveGmChannel", () => {
  it("registers the module's query on install", () => {
    const queries = stubFoundry(null);
    const channel = liveGmChannel(vi.fn());
    channel.install(echo, () => true, createSerializer());
    expect(Object.keys(queries)).toEqual([QUERY_NAME]);
  });

  it("refuses when no GM is online", async () => {
    stubFoundry(null);
    const channel = liveGmChannel(vi.fn());
    await expect(channel.ask("echo", 1)).resolves.toEqual(refused("no-gm"));
  });

  it("runs the GM's own request here, once started", async () => {
    stubFoundry({ id: "gm1", query: vi.fn() });
    const channel = liveGmChannel(vi.fn());
    channel.install(echo, () => true, createSerializer());
    const answer = channel.ask("echo", 7);
    channel.markStarted();
    await expect(answer).resolves.toEqual({ ok: true, value: [7, "gm1"] });
  });

  it("runs requests in the queue it is given, under the action's key", async () => {
    stubFoundry({ id: "gm1", query: vi.fn() });
    const queue = createSerializer();
    const keys: string[] = [];
    const serial: Serializer = (key, task) => {
      keys.push(key);
      return queue(key, task);
    };
    const channel = liveGmChannel(vi.fn());
    channel.install(echo, () => true, serial);
    channel.markStarted();
    await channel.ask("echo", 1);
    expect(keys).toEqual(["k"]);
  });

  it("fails the GM's own request before install", async () => {
    stubFoundry({ id: "gm1", query: vi.fn() });
    const channel = liveGmChannel(vi.fn());
    await expect(channel.ask("echo", 7)).resolves.toEqual(refused("failed"));
  });

  it("sends a player's request to the active GM", async () => {
    const query = vi.fn(() => Promise.resolve({ ok: true }));
    stubFoundry({ id: "other", query });
    const channel = liveGmChannel(vi.fn());
    await expect(channel.ask("echo", 2)).resolves.toEqual({ ok: true });
    expect(query).toHaveBeenCalledWith(
      QUERY_NAME,
      { action: "echo", payload: 2 },
      { timeout: 20_000 },
    );
  });

  it("answers a query the server forwards, in a browser without locks", async () => {
    const queries = stubFoundry(null);
    const channel = liveGmChannel(vi.fn());
    channel.install(echo, () => true, createSerializer());
    channel.markStarted();
    const handler = queries[QUERY_NAME];
    await expect(
      handler?.(
        { action: "echo", payload: 3 },
        { user: { id: "p1", isGM: false } },
      ),
    ).resolves.toEqual({ ok: true, value: [3, "p1"] });
  });
});
