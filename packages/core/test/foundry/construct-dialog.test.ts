import { afterEach, describe, expect, it, vi } from "vitest";
import { askConstruct } from "../../src/foundry/construct-dialog.ts";
import type { ConstructQuestion } from "../../src/foundry/construct-pick.ts";
import { fakeWorld, stubNumberFormat } from "../fakes.ts";

/** The Construct Forge's list dialog, in the `outcome-ask` chunk. */

const M = "immersive-bastions";

const question: ConstructQuestion = {
  room: "Forge <b>",
  options: [
    { id: "mmAnimatedBroom0", name: "Broom", days: 7, gold: 250, needs: "MM" },
    { id: "mmAnimatedFlying", name: "Sword <i>", days: 7, gold: 250 },
    { id: "mmShieldGuardian", name: "Guardian", days: 63, gold: 25000 },
  ],
};

const contentOf = (form: ReturnType<typeof vi.fn>): string =>
  (form.mock.calls[0] as unknown as string[])[1] ?? "";

describe("askConstruct", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists each construct with its days and cost, one radio each", async () => {
    // Arrange
    stubNumberFormat();
    const { port } = fakeWorld();
    const form = vi.fn(() =>
      Promise.resolve({ construct: "mmShieldGuardian" }),
    );

    // Act
    const picked = await askConstruct(question, port, form);

    // Assert
    expect(picked).toBe("mmShieldGuardian");
    const content = contentOf(form);
    expect(content.match(/type="radio"/g)).toHaveLength(3);
    expect(content).toContain(
      `${M}.constructs.row {&quot;name&quot;:&quot;Guardian&quot;,&quot;days&quot;:&quot;63&quot;,&quot;gold&quot;:&quot;25,000&quot;}`,
    );
    expect(content).not.toContain("<b>");
    expect(content).not.toContain("<i>");
  });

  it("shows a construct whose pack is missing disabled, with what it needs", async () => {
    // Arrange
    const { port } = fakeWorld();
    const form = vi.fn(() => Promise.resolve(null));

    // Act
    await askConstruct(question, port, form);

    // Assert: the first one that can be chosen is checked
    const content = contentOf(form);
    expect(content).toMatch(/value="mmAnimatedBroom0" disabled>/);
    expect(content).toContain("MM");
    expect(content).toMatch(/value="mmAnimatedFlying" checked>/);
  });

  it("greys out the whole row of a construct that can't be chosen, and only that row", async () => {
    // Arrange
    const { port } = fakeWorld();
    const form = vi.fn(() => Promise.resolve(null));

    // Act
    await askConstruct(question, port, form);

    // Assert: Foundry's dialog is outside the stylesheet's scope
    const rows = contentOf(form).match(/<label[^>]*>/g) ?? [];
    expect(rows).toEqual([
      '<label class="checkbox" style="opacity:.5">',
      '<label class="checkbox">',
      '<label class="checkbox">',
    ]);
  });

  it("is null when closed, or for a construct not offered or disabled", async () => {
    const { port } = fakeWorld();
    const answer = (value: Readonly<Record<string, string>> | null) =>
      askConstruct(question, port, () => Promise.resolve(value));

    expect(await answer(null)).toBeNull();
    expect(await answer({ construct: "efaWarforgedTita" })).toBeNull();
    expect(await answer({ construct: "mmAnimatedBroom0" })).toBeNull();
    expect(await answer({})).toBeNull();
  });
});
