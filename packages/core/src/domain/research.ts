/**
 * Research at the lore rooms (docs/PLAN.md 8.6): the note the owner gives
 * when the order is issued. The Library, the Archive and the Museum take
 * a topic; the Trophy Room a topic or its trinket hunt; the Pub's spies
 * an optional creature to look for; the Inquisitive Agency the person to
 * watch. The Noble Residence's Recruit asks its news the same way: whom,
 * and from which settlement the noble comes (docs/PLAN.md 8.13); a helm's
 * Travel its destination. The note is kept on the facility, which the
 * owner writes, so every read is checked and cleaned.
 */
import { INQUISITIVE_AGENCY, MUSEUM } from "./khorvaire-rooms.ts";
import { CULT_ARCHIVE } from "./room-kind.ts";

export type ResearchNote =
  | { readonly kind: "lore"; readonly topic: string }
  | { readonly kind: "trinket" }
  | { readonly kind: "spies"; readonly creature: string }
  | { readonly kind: "news"; readonly who: string; readonly place: string }
  | { readonly kind: "watch"; readonly person: string }
  | { readonly kind: "travel"; readonly destination: string };

export type NoteKind = ResearchNote["kind"];

export const LIBRARY = "library";
export const ARCHIVE = "archive";
export const TROPHY_ROOM = "trophyRoom";
export const PUB = "pub";
export { CULT_ARCHIVE };

/** The longest topic or creature name kept. */
export const MAX_TOPIC = 200;
/** A stored text much longer than any typed one is a forged flag. */
const MAX_RAW = MAX_TOPIC * 4;

const KINDS: Readonly<Record<string, readonly NoteKind[]>> = Object.freeze({
  [LIBRARY]: Object.freeze(["lore"] as const),
  [ARCHIVE]: Object.freeze(["lore"] as const),
  [CULT_ARCHIVE]: Object.freeze(["lore"] as const),
  [TROPHY_ROOM]: Object.freeze(["lore", "trinket"] as const),
  [PUB]: Object.freeze(["spies"] as const),
  [MUSEUM]: Object.freeze(["lore"] as const),
  [INQUISITIVE_AGENCY]: Object.freeze(["watch"] as const),
});

/** Whether the room's lore comes as if by the Legend Lore spell. */
export function legendLore(kind: string): boolean {
  return kind === ARCHIVE || kind === CULT_ARCHIVE || kind === MUSEUM;
}

/** Characters that would start an enricher or markup in a card or page. */
const UNSAFE = /[[\]{}@<>]/g;
const SPACES = /\s+/g;

/** Plain text: no enricher or markup characters, single spaces, capped. */
export function cleanText(raw: string, max: number = MAX_TOPIC): string {
  return raw.replace(UNSAFE, "").replace(SPACES, " ").trim().slice(0, max);
}

/** What the room asks when research is issued; none for other rooms. */
export function noteKinds(subtype: string): readonly NoteKind[] {
  return Object.hasOwn(KINDS, subtype) ? (KINDS[subtype] ?? []) : [];
}

/** Whether issuing this order at this room asks for a note first. */
export function asksNote(subtype: string, order: string): boolean {
  return order === "research" && noteKinds(subtype).length > 0;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A stored text, cleaned; undefined when it isn't text or far too long. */
function readText(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > MAX_RAW) return undefined;
  return cleanText(value);
}

/** A note as stored, checked and cleaned; undefined when it doesn't read. */
export function readNote(raw: unknown): ResearchNote | undefined {
  if (!isRecord(raw)) return undefined;
  if (raw.kind === "trinket") return { kind: "trinket" };
  if (raw.kind === "lore") {
    const topic = readText(raw.topic);
    return topic ? { kind: "lore", topic } : undefined;
  }
  if (raw.kind === "spies") {
    const creature = raw.creature === undefined ? "" : readText(raw.creature);
    return creature === undefined ? undefined : { kind: "spies", creature };
  }
  if (raw.kind === "news") {
    const who = readText(raw.who);
    const place = readText(raw.place);
    return who && place ? { kind: "news", who, place } : undefined;
  }
  if (raw.kind === "watch") {
    const person = readText(raw.person);
    return person ? { kind: "watch", person } : undefined;
  }
  if (raw.kind === "travel") {
    const destination = readText(raw.destination);
    return destination ? { kind: "travel", destination } : undefined;
  }
  return undefined;
}

/** The Trophy Room's hunt finds a trinket on an even face (the item's 1d2). */
export function trinketFound(face: number): boolean {
  return face % 2 === 0;
}

/**
 * The note from the question dialog's fields: the kind picked (or the
 * room's only one) and its text, checked as a stored note is.
 */
export function noteFromForm(
  values: Readonly<Record<string, string>>,
  kinds: readonly NoteKind[],
): ResearchNote | undefined {
  const kind = Object.hasOwn(values, "kind") ? values.kind : kinds[0];
  const note = readNote({
    kind,
    topic: values.topic,
    creature: values.creature,
    who: values.who,
    place: values.place,
    person: values.person,
    destination: values.destination,
  });
  return note && kinds.includes(note.kind) ? note : undefined;
}
