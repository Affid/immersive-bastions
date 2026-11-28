import { describe, expect, it, vi } from "vitest";
import {
  createRequestHandler,
  FOLLOWER_WAIT_MS,
  type GmAction,
  type HandlerDeps,
} from "../../src/foundry/gm-handlers.ts";
import { refused } from "../../src/foundry/gm-request.ts";
import { createSerializer } from "../../src/foundry/serial.ts";

const PLAYER = { id: "player1", isGM: false };

function deps(changes: Partial<HandlerDeps> = {}): HandlerDeps {
  return {
    actions: {},
    started: () => Promise.resolve(),
    isActiveGm: () => true,
    leader: { decided: () => Promise.resolve(), isLeader: () => true },
    serial: createSerializer(),
    delay: () => Promise.resolve(),
    onError: vi.fn(),
    now: () => 0,
    ...changes,
  };
}

const echo: GmAction = (payload, caller) => ({
  key: "bastion1",
  run: () => Promise.resolve({ ok: true, value: { payload, by: caller.id } }),
});

describe("createRequestHandler, from a query", () => {
  it("runs the action with the caller the server named", async () => {
    const handler = createRequestHandler(deps({ actions: { echo } }));
    const answer = await handler.onQuery(
      { action: "echo", payload: { x: 1 } },
      { user: PLAYER, timeout: 20_000 },
    );
    expect(answer).toEqual({
      ok: true,
      value: { payload: { x: 1 }, by: "player1" },
    });
  });

  it.each([
    ["no object", null],
    ["an unknown action", { action: "steal", payload: {} }],
    ["an inherited name", { action: "toString", payload: {} }],
    ["no action", { payload: {} }],
  ])("refuses %s as malformed", async (_label, data) => {
    const handler = createRequestHandler(deps({ actions: { echo } }));
    await expect(handler.onQuery(data, { user: PLAYER })).resolves.toEqual(
      refused("malformed"),
    );
  });

  it("refuses a query without a caller", async () => {
    const handler = createRequestHandler(deps({ actions: { echo } }));
    const data = { action: "echo", payload: {} };
    await expect(handler.onQuery(data, {})).resolves.toEqual(
      refused("malformed"),
    );
    await expect(
      handler.onQuery(data, { user: { id: 3, isGM: false } }),
    ).resolves.toEqual(refused("malformed"));
  });

  it("waits for the module to start before running", async () => {
    let start = (): void => undefined;
    const started = new Promise<void>((resolve) => {
      start = resolve;
    });
    const run = vi.fn(() => Promise.resolve({ ok: true as const }));
    const handler = createRequestHandler(
      deps({
        started: () => started,
        actions: { go: () => ({ key: "k", run }) },
      }),
    );
    const answer = handler.onQuery(
      { action: "go", payload: 0 },
      { user: PLAYER },
    );
    await Promise.resolve();
    expect(run).not.toHaveBeenCalled();
    start();
    await expect(answer).resolves.toEqual({ ok: true });
  });

  it("refuses when this client isn't the active GM", async () => {
    const handler = createRequestHandler(
      deps({ actions: { echo }, isActiveGm: () => false }),
    );
    await expect(
      handler.onQuery({ action: "echo", payload: 0 }, { user: PLAYER }),
    ).resolves.toEqual(refused("not-active-gm"));
  });

  it("takes at most 20 requests from one user in any 10 seconds", async () => {
    // Arrange
    let now = 1_000;
    const handler = createRequestHandler(
      deps({ actions: { echo }, now: () => now }),
    );
    const ask = (user = PLAYER) =>
      handler.onQuery({ action: "echo", payload: 0 }, { user });

    // Act
    const first = await Promise.all(Array.from({ length: 20 }, () => ask()));
    const flooded = await ask();
    const otherUser = await ask({ id: "player2", isGM: false });
    now += 9_999;
    const tooSoon = await ask();
    now += 1;
    const later = await ask();

    // Assert
    expect(first.every((answer) => answer.ok)).toBe(true);
    expect(flooded).toEqual(refused("busy"));
    expect(otherUser.ok).toBe(true);
    expect(tooSoon).toEqual(refused("busy"));
    expect(later.ok).toBe(true);
  });

  it("refuses at once when this client isn't the active GM", async () => {
    const decided = vi.fn(() => new Promise<void>(() => undefined));
    const handler = createRequestHandler(
      deps({
        actions: { echo },
        isActiveGm: () => false,
        leader: { decided, isLeader: () => false },
      }),
    );
    await expect(
      handler.onQuery({ action: "echo", payload: 0 }, { user: PLAYER }),
    ).resolves.toEqual(refused("not-active-gm"));
    expect(decided).not.toHaveBeenCalled();
  });

  it("leaves the answer to the leading tab", async () => {
    const delay = vi.fn(() => Promise.resolve());
    const run = vi.fn(() => Promise.resolve({ ok: true as const }));
    const handler = createRequestHandler(
      deps({
        actions: { go: () => ({ key: "k", run }) },
        leader: { decided: () => Promise.resolve(), isLeader: () => false },
        delay,
      }),
    );
    await expect(
      handler.onQuery({ action: "go", payload: 0 }, { user: PLAYER }),
    ).resolves.toEqual(refused("not-active-gm"));
    expect(delay).toHaveBeenCalledWith(FOLLOWER_WAIT_MS);
    expect(run).not.toHaveBeenCalled();
  });

  it("passes on an action's early refusal", async () => {
    const handler = createRequestHandler(
      deps({ actions: { no: () => refused("forbidden") } }),
    );
    await expect(
      handler.onQuery({ action: "no", payload: 0 }, { user: PLAYER }),
    ).resolves.toEqual(refused("forbidden"));
  });

  it("answers a failure, and reports it, when an action throws", async () => {
    const onError = vi.fn();
    const boom: GmAction = () => ({
      key: "k",
      run: () => Promise.reject(new Error("boom")),
    });
    const handler = createRequestHandler(deps({ actions: { boom }, onError }));
    await expect(
      handler.onQuery({ action: "boom", payload: 0 }, { user: PLAYER }),
    ).resolves.toEqual(refused("failed"));
    expect(onError).toHaveBeenCalled();
  });

  it("runs requests for one bastion one after another", async () => {
    const order: string[] = [];
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow: GmAction = () => ({
      key: "b1",
      run: async () => {
        order.push("slow start");
        await gate;
        order.push("slow end");
        return { ok: true };
      },
    });
    const fast: GmAction = () => ({
      key: "b1",
      run: () => {
        order.push("fast");
        return Promise.resolve({ ok: true });
      },
    });
    const handler = createRequestHandler(deps({ actions: { slow, fast } }));
    const first = handler.onQuery(
      { action: "slow", payload: 0 },
      { user: PLAYER },
    );
    const second = handler.onQuery(
      { action: "fast", payload: 0 },
      { user: PLAYER },
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(["slow start", "slow end", "fast"]);
  });
});

describe("createRequestHandler, on the GM's own client", () => {
  it("takes the GM's own requests without a limit", async () => {
    const handler = createRequestHandler(deps({ actions: { echo } }));
    const gm = { id: "gm", isGM: true };
    const answers = await Promise.all(
      Array.from({ length: 25 }, () =>
        handler.local({ action: "echo", payload: 0 }, gm),
      ),
    );
    expect(answers.every((answer) => answer.ok)).toBe(true);
  });

  it("runs at once, whichever tab leads", async () => {
    const handler = createRequestHandler(
      deps({
        actions: { echo },
        leader: { decided: () => Promise.resolve(), isLeader: () => false },
      }),
    );
    const answer = await handler.local(
      { action: "echo", payload: 1 },
      { id: "gm", isGM: true },
    );
    expect(answer).toEqual({ ok: true, value: { payload: 1, by: "gm" } });
  });

  it("refuses an unknown action", async () => {
    const handler = createRequestHandler(deps());
    await expect(
      handler.local({ action: "steal", payload: 0 }, { id: "gm", isGM: true }),
    ).resolves.toEqual(refused("malformed"));
  });
});
