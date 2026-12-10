import { describe, expect, it } from "vitest";
import { busy, onPress } from "../../src/foundry/busy.ts";

/** A promise settled from the test. */
function pending() {
  let resolve: () => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe("busy", () => {
  it("disables the button until its work is done", async () => {
    // Arrange
    const button = { disabled: false };
    const work = pending();

    // Act
    const running = busy(button, () => work.promise);
    const during = button.disabled;
    work.resolve();
    await running;

    // Assert
    expect(during).toBe(true);
    expect(button.disabled).toBe(false);
  });

  it("starts the work at once, before anything else runs", () => {
    // Arrange
    const button = { disabled: false };
    let started = false;

    // Act
    void busy(button, () => {
      started = true;
      return Promise.resolve();
    });

    // Assert
    expect(started).toBe(true);
  });

  it("starts nothing on a second press while the first runs", async () => {
    // Arrange
    const button = { disabled: false };
    const work = pending();
    let runs = 0;
    const press = () =>
      busy(button, () => {
        runs += 1;
        return work.promise;
      });

    // Act
    const first = press();
    await press();
    work.resolve();
    await first;

    // Assert
    expect(runs).toBe(1);
  });

  it("enables the button again after a failure and passes the failure on", async () => {
    // Arrange
    const button = { disabled: false };
    const failure = new Error("refused");

    // Act
    const running = busy(button, () => Promise.reject(failure));

    // Assert
    await expect(running).rejects.toBe(failure);
    expect(button.disabled).toBe(false);
  });

  it("enables the button again when the work throws before it starts", async () => {
    // Arrange
    const button = { disabled: false };
    const failure = new Error("no dialog");

    // Act
    const running = busy(button, () => {
      throw failure;
    });

    // Assert
    await expect(running).rejects.toBe(failure);
    expect(button.disabled).toBe(false);
  });
});

describe("onPress", () => {
  /** A button that keeps its click listener. */
  function button() {
    let click = (): void => undefined;
    return {
      disabled: false,
      addEventListener: (_type: string, fn: () => void) => {
        click = fn;
      },
      press: () => {
        click();
      },
    };
  }

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("runs the work once for two quick presses", async () => {
    // Arrange
    const pressed = button();
    const work = pending();
    let runs = 0;
    onPress(
      pressed,
      () => {
        runs += 1;
        return work.promise;
      },
      () => undefined,
    );

    // Act
    pressed.press();
    pressed.press();
    work.resolve();
    await flush();

    // Assert
    expect(runs).toBe(1);
    expect(pressed.disabled).toBe(false);
  });

  it("reports a failure", async () => {
    // Arrange
    const pressed = button();
    const failure = new Error("refused");
    const reported: unknown[] = [];
    onPress(
      pressed,
      () => Promise.reject(failure),
      (error) => reported.push(error),
    );

    // Act
    pressed.press();
    await flush();

    // Assert
    expect(reported).toEqual([failure]);
  });
});
