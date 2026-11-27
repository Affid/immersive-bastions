import { describe, expect, it, vi } from "vitest";
import {
  ANSWER_TIMEOUT_MS,
  askGm,
  QUERY_NAME,
  readAnswer,
  refused,
  type GmLink,
  type GmTarget,
} from "../../src/foundry/gm-request.ts";

function link(changes: Partial<GmLink> = {}): GmLink {
  return {
    activeGm: () => null,
    canQuery: () => true,
    local: () => Promise.resolve({ ok: true }),
    // Never resolves unless a test says so: the answer comes first.
    delay: () => new Promise<void>(() => undefined),
    onError: vi.fn(),
    ...changes,
  };
}

function target(query: GmTarget["query"], self = false): GmTarget {
  return { self, query };
}

describe("askGm", () => {
  it("refuses when no GM is online", async () => {
    await expect(askGm(link(), "pay", {})).resolves.toEqual(refused("no-gm"));
  });

  it("runs on this client when it is the active GM", async () => {
    const local = vi.fn(() => Promise.resolve({ ok: true as const, value: 3 }));
    const query = vi.fn();
    const answer = await askGm(
      link({ activeGm: () => target(query, true), local }),
      "pay",
      { entryId: "e" },
    );
    expect(answer).toEqual({ ok: true, value: 3 });
    expect(local).toHaveBeenCalledWith({
      action: "pay",
      payload: { entryId: "e" },
    });
    expect(query).not.toHaveBeenCalled();
  });

  it("asks the active GM with the module's query and a timeout", async () => {
    const query = vi.fn(() => Promise.resolve({ ok: true, value: "done" }));
    const answer = await askGm(
      link({ activeGm: () => target(query) }),
      "deposit",
      { gp: 5 },
    );
    expect(answer).toEqual({ ok: true, value: "done" });
    expect(query).toHaveBeenCalledWith(
      QUERY_NAME,
      { action: "deposit", payload: { gp: 5 } },
      { timeout: ANSWER_TIMEOUT_MS },
    );
  });

  it("refuses when this user may not send queries", async () => {
    const query = vi.fn();
    const answer = await askGm(
      link({ activeGm: () => target(query), canQuery: () => false }),
      "pay",
      {},
    );
    expect(answer).toEqual(refused("no-query"));
    expect(query).not.toHaveBeenCalled();
  });

  it("passes on the GM's refusal", async () => {
    const query = (): Promise<unknown> =>
      Promise.resolve({ ok: false, code: "short" });
    await expect(
      askGm(link({ activeGm: () => target(query) }), "pay", {}),
    ).resolves.toEqual(refused("short"));
  });

  it("calls a query that failed a failure, and reports it", async () => {
    const onError = vi.fn();
    const query = (): Promise<unknown> => Promise.reject(new Error("boom"));
    await expect(
      askGm(link({ activeGm: () => target(query), onError }), "pay", {}),
    ).resolves.toEqual(refused("failed"));
    expect(onError).toHaveBeenCalled();
  });

  it("calls Foundry's own timeout a timeout", async () => {
    const onError = vi.fn();
    const query = (): Promise<unknown> =>
      Promise.reject(new Error("operation has timed out"));
    await expect(
      askGm(link({ activeGm: () => target(query), onError }), "pay", {}),
    ).resolves.toEqual(refused("timeout"));
    expect(onError).not.toHaveBeenCalled();
  });

  it("gives up after its own timeout when no answer ever comes", async () => {
    const query = (): Promise<unknown> => new Promise(() => undefined);
    const answer = await askGm(
      link({ activeGm: () => target(query), delay: () => Promise.resolve() }),
      "pay",
      {},
    );
    expect(answer).toEqual(refused("timeout"));
  });
});

describe("readAnswer", () => {
  it("reads an answer and a refusal", () => {
    expect(readAnswer({ ok: true, value: [1] })).toEqual({
      ok: true,
      value: [1],
    });
    expect(readAnswer({ ok: true })).toEqual({ ok: true });
    expect(readAnswer({ ok: false, code: "busy" })).toEqual(refused("busy"));
  });

  it.each([null, "yes", { ok: "true" }, { ok: false, code: "Bad Code!" }])(
    "calls %j a failure",
    (raw) => {
      expect(readAnswer(raw)).toEqual(refused("failed"));
    },
  );
});
