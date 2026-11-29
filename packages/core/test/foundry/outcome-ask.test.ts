import { describe, expect, it, vi } from "vitest";
import { askNote, type FormDialog } from "../../src/foundry/outcome-ask.ts";
import { fakeWorld } from "../fakes.ts";

function setup(answer: Readonly<Record<string, string>> | null) {
  const world = fakeWorld();
  const form = vi.fn<FormDialog>(() => Promise.resolve(answer));
  return { world, form };
}

describe("askNote", () => {
  it("asks a Library for a topic it must give", async () => {
    // Arrange
    const { world, form } = setup({ topic: " The Crown of Horns " });

    // Act
    const note = await askNote(
      { room: "Library <b>", kinds: ["lore"] },
      world.port,
      form,
    );

    // Assert
    expect(note).toEqual({ kind: "lore", topic: "The Crown of Horns" });
    const content = form.mock.calls[0]?.[1] ?? "";
    expect(content).toContain('name="topic"');
    expect(content).toContain("required");
    expect(content).toContain("Library &lt;b&gt;");
    expect(content).not.toContain('type="radio"');
  });

  it("offers the Trophy Room lore or the trinket hunt", async () => {
    // Arrange
    const { world, form } = setup({ kind: "trinket", topic: "" });

    // Act
    const note = await askNote(
      { room: "Trophy Room", kinds: ["lore", "trinket"] },
      world.port,
      form,
    );

    // Assert
    expect(note).toEqual({ kind: "trinket" });
    const content = form.mock.calls[0]?.[1] ?? "";
    expect(content).toContain('value="lore"');
    expect(content).toContain('value="trinket"');
    expect(content).not.toContain("required");
  });

  it("asks the Pub for a creature, which may be left empty", async () => {
    // Arrange
    const { world, form } = setup({ creature: "" });

    // Act
    const note = await askNote(
      { room: "Pub", kinds: ["spies"] },
      world.port,
      form,
    );

    // Assert
    expect(note).toEqual({ kind: "spies", creature: "" });
    expect(form.mock.calls[0]?.[1]).toContain('name="creature"');
  });

  it("warns and gives nothing for an empty topic", async () => {
    // Arrange
    const { world, form } = setup({ topic: " [] " });

    // Act
    const note = await askNote(
      { room: "Archive", kinds: ["lore"] },
      world.port,
      form,
    );

    // Assert
    expect(note).toBeNull();
    expect(world.notices.some((n) => n.level === "warn")).toBe(true);
  });

  it("gives nothing when the dialog is closed", async () => {
    const { world, form } = setup(null);
    expect(
      await askNote({ room: "Library", kinds: ["lore"] }, world.port, form),
    ).toBeNull();
  });
});
