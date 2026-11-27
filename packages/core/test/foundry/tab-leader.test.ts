import { describe, expect, it, vi } from "vitest";
import {
  electLeader,
  type LockManagerLike,
} from "../../src/foundry/tab-leader.ts";

type Grant = (lock: object | null) => Promise<unknown>;

/** A lock manager whose lock another tab may already hold. */
function locks(heldElsewhere: boolean): LockManagerLike & {
  readonly waiting: Grant[];
} {
  const waiting: Grant[] = [];
  return {
    waiting,
    request(_name, options, callback) {
      const grant = callback as Grant;
      if (options.ifAvailable) {
        void grant(heldElsewhere ? null : {});
        return Promise.resolve();
      }
      waiting.push(grant);
      return Promise.resolve();
    },
  };
}

describe("electLeader", () => {
  it("leads in every tab when the browser has no locks", async () => {
    const leader = electLeader(undefined, "n", vi.fn());
    await leader.decided();
    expect(leader.isLeader()).toBe(true);
  });

  it("leads when no other tab holds the lock", async () => {
    const leader = electLeader(locks(false), "n", vi.fn());
    await leader.decided();
    expect(leader.isLeader()).toBe(true);
  });

  it("follows while another tab leads, and takes over after it", async () => {
    const manager = locks(true);
    const leader = electLeader(manager, "n", vi.fn());
    await leader.decided();
    expect(leader.isLeader()).toBe(false);
    expect(manager.waiting).toHaveLength(1);
    void manager.waiting[0]?.({});
    expect(leader.isLeader()).toBe(true);
  });

  it("asks for the lock only once, on first use", async () => {
    const manager = locks(false);
    const request = vi.fn((...args: Parameters<LockManagerLike["request"]>) =>
      manager.request(...args),
    );
    const leader = electLeader({ request }, "n", vi.fn());
    expect(request).not.toHaveBeenCalled();
    await leader.decided();
    await leader.decided();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(
      "n",
      { mode: "exclusive", ifAvailable: true },
      expect.any(Function),
    );
  });

  it("leads anyway when the lock manager fails", async () => {
    const onError = vi.fn();
    const leader = electLeader(
      { request: () => Promise.reject(new Error("no")) },
      "n",
      onError,
    );
    await leader.decided();
    expect(leader.isLeader()).toBe(true);
    expect(onError).toHaveBeenCalled();
  });
});
