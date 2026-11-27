import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { throttle } from "../../src/foundry/throttle.ts";

describe("throttle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs the first call at once", () => {
    const fn = vi.fn();

    throttle(fn, 1000)();

    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("folds calls within the wait into one at its end", () => {
    // Arrange
    const fn = vi.fn();
    const call = throttle(fn, 1000);
    call();

    // Act
    vi.advanceTimersByTime(200);
    call();
    call();
    call();

    // Assert
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(799);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("runs at once again after a quiet second", () => {
    // Arrange
    const fn = vi.fn();
    const call = throttle(fn, 1000);
    call();
    vi.advanceTimersByTime(1500);

    // Act
    call();

    // Assert
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("waits no longer than its interval when the clock steps back", () => {
    // Arrange: WSL's clock can be set back while the page runs
    const fn = vi.fn();
    const call = throttle(fn, 1000);
    call();
    vi.setSystemTime(Date.now() - 3_600_000);

    // Act
    call();
    vi.advanceTimersByTime(1000);

    // Assert
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
