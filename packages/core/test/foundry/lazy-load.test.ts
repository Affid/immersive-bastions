import { describe, expect, it, vi } from "vitest";
import { lazyUse, loadFailure } from "../../src/foundry/lazy-load.ts";

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

describe("lazyUse", () => {
  it("loads once for every use, also while the first load is running", async () => {
    // Arrange
    const load = vi.fn(() => Promise.resolve("windows"));
    const use = lazyUse(load, vi.fn(), vi.fn());
    const seen: string[] = [];

    // Act
    use((value) => seen.push(`a:${value}`));
    use((value) => seen.push(`b:${value}`));
    await settle();
    use((value) => seen.push(`c:${value}`));
    await settle();

    // Assert
    expect(load).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(["a:windows", "b:windows", "c:windows"]);
  });

  it("reports a failed load, and tries again on the next use", async () => {
    // Arrange
    const error = new TypeError("Failed to fetch dynamically imported module");
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce("windows");
    const failed = vi.fn();
    const use = lazyUse(load, failed, vi.fn());
    const seen = vi.fn();

    // Act
    use(seen);
    await settle();
    use(seen);
    await settle();

    // Assert
    expect(failed).toHaveBeenCalledExactlyOnceWith(error);
    expect(load).toHaveBeenCalledTimes(2);
    expect(seen).toHaveBeenCalledExactlyOnceWith("windows");
  });

  it("reports a failed load once, however many uses waited for it", async () => {
    // Arrange
    const failed = vi.fn();
    const use = lazyUse(
      () => Promise.reject(new Error("offline")),
      failed,
      vi.fn(),
    );

    // Act
    use(vi.fn());
    use(vi.fn());
    use(vi.fn());
    await settle();

    // Assert
    expect(failed).toHaveBeenCalledTimes(1);
  });

  it("passes an error thrown while using the value to onError, not as a failed load", async () => {
    // Arrange
    const error = new Error("render failed");
    const failed = vi.fn();
    const onError = vi.fn();
    const use = lazyUse(() => Promise.resolve(1), failed, onError);

    // Act
    use(() => {
      throw error;
    });
    await settle();

    // Assert
    expect(onError).toHaveBeenCalledExactlyOnceWith(error);
    expect(failed).not.toHaveBeenCalled();
  });
});

describe("loadFailure", () => {
  it("logs the error and asks the user to reload", () => {
    // Arrange
    const error = new Error("404");
    const onError = vi.fn();
    const notify = vi.fn();
    const report = loadFailure(
      { notify, localize: (key) => `[${key}]` },
      onError,
    );

    // Act
    report(error);

    // Assert
    expect(onError).toHaveBeenCalledExactlyOnceWith(error);
    expect(notify).toHaveBeenCalledExactlyOnceWith(
      "error",
      "[immersive-bastions.windows.loadFailed]",
    );
  });
});
