import { describe, expect, it, vi } from "vitest";
import { wrapMethod } from "../../src/foundry/method-wrap.ts";

class Counter {
  count = 1;
  add(n: number): number {
    this.count += n;
    return this.count;
  }
}

describe("wrapMethod", () => {
  it("calls the wrapper with the original bound to the instance", () => {
    // Arrange
    const counter = new Counter();

    // Act
    wrapMethod(counter, "add", (original, n: number) => original(n * 10));

    // Assert
    expect(counter.add(2)).toBe(21);
    expect(counter.count).toBe(21);
  });

  it("keeps a method replaced earlier in the chain", () => {
    // Arrange: another module replaced the method on the instance first
    const counter = new Counter();
    const earlier = vi.fn((n: number) => n + 100);
    Object.assign(counter, { add: earlier });

    // Act
    wrapMethod(counter, "add", (original, n: number) => original(n) * 2);

    // Assert
    expect(counter.add(1)).toBe(202);
    expect(earlier).toHaveBeenCalledWith(1);
  });

  it("refuses to wrap something that isn't a function", () => {
    expect(() => {
      wrapMethod({ add: 3 } as unknown as Counter, "add", (o) => o(0));
    }).toThrow('"add" is not a method');
  });
});
