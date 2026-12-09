import { describe, expect, it, vi } from "vitest";
import {
  askDrinker,
  askNote,
  type FormDialog,
} from "../../src/foundry/outcome-ask.ts";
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

  it("asks the Noble Residence whom and from where, both needed", async () => {
    // Arrange
    const { world, form } = setup({ who: " Zara ", place: "Waterdeep" });

    // Act
    const note = await askNote(
      { room: "Residence", kinds: ["news"] },
      world.port,
      form,
    );

    // Assert
    expect(note).toEqual({ kind: "news", who: "Zara", place: "Waterdeep" });
    const [title, content = "", ok] = form.mock.calls[0] ?? [];
    expect(title).toContain("immersive-bastions.research.news.title");
    expect(ok).toContain("immersive-bastions.research.news.ok");
    expect(content).toContain('name="who"');
    expect(content).toContain('name="place"');
    expect(content.match(/required/g)).toHaveLength(2);
  });

  it("warns and gives nothing for news without a settlement", async () => {
    // Arrange
    const { world, form } = setup({ who: "Zara", place: " " });

    // Act
    const note = await askNote(
      { room: "Residence", kinds: ["news"] },
      world.port,
      form,
    );

    // Assert
    expect(note).toBeNull();
    expect(world.notices.at(-1)?.message).toContain("research.news.noTopic");
  });

  it("asks the Inquisitive Agency whom to watch, in its own words", async () => {
    // Arrange
    const { world, form } = setup({ person: " Baron Ilyan " });

    // Act
    const note = await askNote(
      { room: "Agency", kinds: ["watch"] },
      world.port,
      form,
    );

    // Assert
    expect(note).toEqual({ kind: "watch", person: "Baron Ilyan" });
    const [title, content = "", ok] = form.mock.calls[0] ?? [];
    expect(title).toContain("immersive-bastions.research.watch.title");
    expect(ok).toContain("immersive-bastions.research.watch.ok");
    expect(content).toContain("immersive-bastions.research.watch.intro");
    expect(content).toContain('name="person"');
    expect(content).toContain("immersive-bastions.research.personHint");
    expect(content.match(/required/g)).toHaveLength(1);
  });

  it("warns and gives nothing when nobody is named to watch", async () => {
    // Arrange
    const { world, form } = setup({ person: " " });

    // Act
    const note = await askNote(
      { room: "Agency", kinds: ["watch"] },
      world.port,
      form,
    );

    // Assert
    expect(note).toBeNull();
    expect(world.notices.at(-1)?.message).toContain("research.watch.noTopic");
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

describe("askDrinker", () => {
  const characters = [
    { uuid: "Actor.a", name: "Ann <b>" },
    { uuid: "Actor.b", name: "Bo" },
  ];

  it("lists the characters to pick, escaped, and gives the one picked", async () => {
    // Arrange
    const { world, form } = setup({ target: "Actor.b" });

    // Act
    const picked = await askDrinker(
      { drink: "Moonlight Serenade", characters },
      world.port,
      form,
    );

    // Assert
    expect(picked).toBe("Actor.b");
    const content = form.mock.calls[0]?.[1] ?? "";
    expect(content).toContain('value="Actor.a"');
    expect(content).toContain("Ann &lt;b&gt;");
  });

  it("gives nothing for a closed dialog or a character not offered", async () => {
    const closed = setup(null);
    const forged = setup({ target: "Actor.z" });
    expect(
      await askDrinker(
        { drink: "x", characters },
        closed.world.port,
        closed.form,
      ),
    ).toBeNull();
    expect(
      await askDrinker(
        { drink: "x", characters },
        forged.world.port,
        forged.form,
      ),
    ).toBeNull();
  });
});
