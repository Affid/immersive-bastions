import { describe, expect, it, vi } from "vitest";
import { servicesLoader } from "../../src/foundry/gm-services-load.ts";
import type { GmServices } from "../../src/foundry/gm-services.ts";

const services: GmServices = Object.freeze({
  applySlots: vi.fn(() => Promise.resolve()),
  circleDone: vi.fn(() => Promise.resolve()),
  passVisits: vi.fn(() => Promise.resolve()),
  endVisits: vi.fn(() => Promise.resolve()),
  guildDone: vi.fn(() => Promise.resolve()),
  circleCast: vi.fn(() => Promise.resolve({ ok: true as const })),
});

describe("servicesLoader", () => {
  it("loads once and shares the services with every later call", async () => {
    // Arrange
    const load = vi.fn(() => Promise.resolve(services));
    const get = servicesLoader(load);

    // Act
    const [a, b] = await Promise.all([get(), get()]);
    const c = await get();

    // Assert
    expect(load).toHaveBeenCalledTimes(1);
    expect([a, b, c]).toEqual([services, services, services]);
  });

  it("tries once more within the same call when the first load fails", async () => {
    // Arrange
    const load = vi
      .fn<() => Promise<GmServices>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(services);
    const get = servicesLoader(load);

    // Act
    const loaded = await get();

    // Assert
    expect(loaded).toBe(services);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("rejects with the second error after two failed loads", async () => {
    // Arrange
    const second = new Error("still offline");
    const load = vi
      .fn<() => Promise<GmServices>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(second);
    const get = servicesLoader(load);

    // Act
    const result = get();

    // Assert
    await expect(result).rejects.toBe(second);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shares one pair of attempts between calls made while it loads", async () => {
    // Arrange
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    const get = servicesLoader(load);

    // Act
    const results = await Promise.allSettled([get(), get(), get()]);

    // Assert
    expect(results.map((r) => r.status)).toEqual([
      "rejected",
      "rejected",
      "rejected",
    ]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("starts again on the call after a failed one, and keeps that success", async () => {
    // Arrange
    const load = vi
      .fn<() => Promise<GmServices>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(services);
    const get = servicesLoader(load);
    await get().catch(() => undefined);

    // Act
    const loaded = await get();
    await get();

    // Assert
    expect(loaded).toBe(services);
    expect(load).toHaveBeenCalledTimes(3);
  });
});
