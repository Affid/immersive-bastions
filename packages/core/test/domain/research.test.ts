import { describe, expect, it } from "vitest";
import {
  MAX_TOPIC,
  asksNote,
  cleanText,
  legendLore,
  noteFromForm,
  noteKinds,
  readNote,
  trinketFound,
} from "../../src/domain/research.ts";

describe("cleanText", () => {
  it("drops enricher and markup characters and squeezes spaces", () => {
    // Arrange
    const raw = "  The @UUID[x]{Crown}  of <b>Horns</b>  ";

    // Act
    const clean = cleanText(raw);

    // Assert
    expect(clean).toBe("The UUIDxCrown of bHorns/b");
  });

  it("cuts the text at the limit", () => {
    // Arrange
    const raw = "a".repeat(MAX_TOPIC + 50);

    // Act
    const clean = cleanText(raw);

    // Assert
    expect(clean).toHaveLength(MAX_TOPIC);
  });

  it("turns line breaks and tabs into single spaces", () => {
    expect(cleanText("one\n\ttwo\r\nthree")).toBe("one two three");
  });
});

describe("readNote", () => {
  it("reads a lore topic, cleaned", () => {
    // Arrange
    const raw = { kind: "lore", topic: " The {Crown} of Horns " };

    // Act
    const note = readNote(raw);

    // Assert
    expect(note).toEqual({ kind: "lore", topic: "The Crown of Horns" });
  });

  it("refuses a lore note whose topic is empty once cleaned", () => {
    expect(readNote({ kind: "lore", topic: " [] " })).toBeUndefined();
    expect(readNote({ kind: "lore" })).toBeUndefined();
  });

  it("reads a trinket note and drops stray fields", () => {
    expect(readNote({ kind: "trinket", topic: "x" })).toEqual({
      kind: "trinket",
    });
  });

  it("reads a spies note with or without a creature", () => {
    expect(readNote({ kind: "spies", creature: " Strahd " })).toEqual({
      kind: "spies",
      creature: "Strahd",
    });
    expect(readNote({ kind: "spies" })).toEqual({
      kind: "spies",
      creature: "",
    });
  });

  it("refuses unknown kinds, wrong types and forged lengths", () => {
    expect(readNote(null)).toBeUndefined();
    expect(readNote("lore")).toBeUndefined();
    expect(readNote({ kind: "constructor" })).toBeUndefined();
    expect(readNote({ kind: "lore", topic: 5 })).toBeUndefined();
    expect(readNote({ kind: "spies", creature: 5 })).toBeUndefined();
    expect(
      readNote({ kind: "lore", topic: "a".repeat(MAX_TOPIC * 5) }),
    ).toBeUndefined();
  });
});

describe("noteKinds and asksNote", () => {
  it("knows which rooms ask what when research is issued", () => {
    expect(noteKinds("library")).toEqual(["lore"]);
    expect(noteKinds("archive")).toEqual(["lore"]);
    expect(noteKinds("cult-of-the-dragon-archive")).toEqual(["lore"]);
    expect(noteKinds("trophyRoom")).toEqual(["lore", "trinket"]);
    expect(noteKinds("pub")).toEqual(["spies"]);
    expect(noteKinds("smithy")).toEqual([]);
    expect(noteKinds("constructor")).toEqual([]);
  });

  it("asks only for research at those rooms", () => {
    expect(asksNote("library", "research")).toBe(true);
    expect(asksNote("pub", "research")).toBe(true);
    expect(asksNote("library", "maintain")).toBe(false);
    expect(asksNote("gamingHall", "trade")).toBe(false);
    expect(asksNote("smithy", "research")).toBe(false);
  });
});

describe("trinketFound", () => {
  it("finds a trinket on an even face only", () => {
    expect(trinketFound(2)).toBe(true);
    expect(trinketFound(1)).toBe(false);
  });
});

describe("noteFromForm", () => {
  it("reads the topic under the room's only kind", () => {
    expect(noteFromForm({ topic: " Vecna " }, ["lore"])).toEqual({
      kind: "lore",
      topic: "Vecna",
    });
    expect(noteFromForm({ creature: "Strahd" }, ["spies"])).toEqual({
      kind: "spies",
      creature: "Strahd",
    });
  });

  it("reads the kind picked when the room offers two", () => {
    expect(
      noteFromForm({ kind: "trinket", topic: "" }, ["lore", "trinket"]),
    ).toEqual({ kind: "trinket" });
  });

  it("refuses an empty topic, a kind the room lacks, or no kind at all", () => {
    expect(noteFromForm({ topic: "  " }, ["lore"])).toBeUndefined();
    expect(noteFromForm({ kind: "trinket" }, ["lore"])).toBeUndefined();
    expect(noteFromForm({ topic: "x" }, [])).toBeUndefined();
  });
});

describe("the Noble Residence's news", () => {
  it("reads whom and from where, cleaned", () => {
    expect(
      readNote({ kind: "news", who: " Lady [x] Zara ", place: "Waterdeep" }),
    ).toEqual({ kind: "news", who: "Lady x Zara", place: "Waterdeep" });
  });

  it("refuses news without both notes, or with forged lengths", () => {
    expect(readNote({ kind: "news", who: "Zara", place: " " })).toBeUndefined();
    expect(readNote({ kind: "news", place: "Waterdeep" })).toBeUndefined();
    expect(
      readNote({
        kind: "news",
        who: "x".repeat(MAX_TOPIC * 4 + 1),
        place: "a",
      }),
    ).toBeUndefined();
  });

  it("reads the dialog's two fields", () => {
    expect(
      noteFromForm({ who: "Zara", place: "Neverwinter" }, ["news"]),
    ).toEqual({ kind: "news", who: "Zara", place: "Neverwinter" });
    expect(noteFromForm({ who: "Zara" }, ["news"])).toBeUndefined();
    expect(
      noteFromForm({ who: "Zara", place: "Neverwinter" }, ["lore"]),
    ).toBeUndefined();
  });
});

describe("the Museum's and the Inquisitive Agency's research", () => {
  it("asks the Museum a topic, answered as if by Legend Lore", () => {
    expect(noteKinds("museum")).toEqual(["lore"]);
    expect(asksNote("museum", "research")).toBe(true);
    expect(legendLore("museum")).toBe(true);
    expect(legendLore("library")).toBe(false);
  });

  it("asks the Agency whom to watch", () => {
    expect(noteKinds("inquisitive-agency")).toEqual(["watch"]);
    expect(asksNote("inquisitive-agency", "research")).toBe(true);
    expect(legendLore("inquisitive-agency")).toBe(false);
  });

  it("reads the person to watch, cleaned and capped as a topic", () => {
    expect(readNote({ kind: "watch", person: " Baron {x} Ilyan " })).toEqual({
      kind: "watch",
      person: "Baron x Ilyan",
    });
    expect(readNote({ kind: "watch", person: " " })).toBeUndefined();
    expect(readNote({ kind: "watch" })).toBeUndefined();
    expect(
      readNote({ kind: "watch", person: "x".repeat(MAX_TOPIC * 4 + 1) }),
    ).toBeUndefined();
  });

  it("reads the dialog's field, only where the room asks for it", () => {
    expect(noteFromForm({ person: "Ilyan" }, ["watch"])).toEqual({
      kind: "watch",
      person: "Ilyan",
    });
    expect(noteFromForm({ person: "" }, ["watch"])).toBeUndefined();
    expect(noteFromForm({ person: "Ilyan" }, ["lore"])).toBeUndefined();
  });
});
