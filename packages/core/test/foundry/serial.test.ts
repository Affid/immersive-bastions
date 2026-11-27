import { describe, expect, it } from "vitest";
import { createSerializer } from "../../src/foundry/serial.ts";

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

describe("createSerializer", () => {
  it("runs tasks with the same key one after another", async () => {
    // Arrange
    const serial = createSerializer();
    const order: string[] = [];
    const task = (name: string) => async () => {
      order.push(`${name} start`);
      await tick();
      order.push(`${name} end`);
    };

    // Act
    await Promise.all([serial("a", task("one")), serial("a", task("two"))]);

    // Assert
    expect(order).toEqual(["one start", "one end", "two start", "two end"]);
  });

  it("goes on after a failed task and passes its error to the caller", async () => {
    const serial = createSerializer();

    const failed = serial("a", () => Promise.reject(new Error("boom")));
    const next = serial("a", () => Promise.resolve(2));

    await expect(failed).rejects.toThrow("boom");
    await expect(next).resolves.toBe(2);
  });

  it("lets tasks with other keys overlap", async () => {
    const serial = createSerializer();
    const order: string[] = [];

    await Promise.all([
      serial("a", async () => {
        order.push("a start");
        await tick();
        order.push("a end");
      }),
      serial("b", () => {
        order.push("b");
        return Promise.resolve();
      }),
    ]);

    expect(order.indexOf("b")).toBeLessThan(order.indexOf("a end"));
  });
});
