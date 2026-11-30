import { describe, expect, it, vi } from "vitest";
import { askGarden } from "../../src/foundry/garden-dialog.ts";
import { fakeWorld } from "../fakes.ts";

const question = (slots: number) => ({
  room: "Garden <b>",
  types: slots === 2 ? ["food", "herb"] : ["food"],
  slots,
  options: ["decorative", "food", "herb", "poison"],
});

describe("askGarden", () => {
  it("asks only the type for one garden", async () => {
    const { port } = fakeWorld();
    const form = vi.fn(() => Promise.resolve({ type: "poison" }));
    expect(await askGarden(question(1), port, form)).toEqual({
      slot: 0,
      type: "poison",
    });
    const content = (form.mock.calls[0] as unknown as string[])[1] ?? "";
    expect(content).not.toContain('name="slot"');
    expect(content).not.toContain("<b>");
  });

  it("asks which garden too when Vast", async () => {
    const { port } = fakeWorld();
    const form = vi.fn(() =>
      Promise.resolve({ slot: "1", type: "decorative" }),
    );
    expect(await askGarden(question(2), port, form)).toEqual({
      slot: 1,
      type: "decorative",
    });
    const content = (form.mock.calls[0] as unknown as string[])[1] ?? "";
    expect(content).toContain('name="slot"');
  });

  it("is null when closed or the type is unknown", async () => {
    const { port } = fakeWorld();
    expect(
      await askGarden(question(1), port, () => Promise.resolve(null)),
    ).toBeNull();
    expect(
      await askGarden(question(1), port, () =>
        Promise.resolve({ type: "roses" }),
      ),
    ).toBeNull();
  });
});
