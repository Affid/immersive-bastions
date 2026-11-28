import {
  isSlotSubtype,
  parseSlotField,
  SLOT_SIZES,
  type SlotKind,
  type SlotSize,
  type SlotTable,
  type SlotTableCell,
} from "../domain/slot-table.ts";

/**
 * The slot table window's fields (docs/PLAN.md 8.4): one per facility
 * type, size and kind, named `${subtype}.${size}.${kind}`; the rows they
 * sit in; and the typed text read back into cells.
 */

export const SLOT_KINDS: readonly SlotKind[] = ["hirelings", "defenders"];

/** A facility type: its dnd5e subtype key and the name shown for it. */
export interface FacilityType {
  readonly key: string;
  readonly label: string;
}

/** A field as the form holds it. */
export interface SlotField {
  readonly name: string;
  readonly value: string;
}

export interface ReadFields {
  /** One per facility and size the fields name, in the fields' order. */
  readonly cells: readonly SlotTableCell[];
  /** The names of the fields that aren't counts in their range. */
  readonly invalid: readonly string[];
}

export const slotFieldName = (
  subtype: string,
  size: SlotSize,
  kind: SlotKind,
): string => `${subtype}.${size}.${kind}`;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A label as dnd5e writes it: a string, or an object with one. */
function labelOf(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  return isRecord(value) && typeof value.label === "string"
    ? value.label
    : undefined;
}

/**
 * dnd5e's special facility subtypes (`CONFIG.DND5E.facilities.types
 * .special.subtypes`), labels localized; keys a table can't store are
 * left out.
 */
export function knownFacilityTypes(
  raw: unknown,
  localize: (key: string) => string,
): readonly FacilityType[] {
  if (!isRecord(raw)) return [];
  return Object.entries(raw).flatMap(([key, value]) => {
    const label = labelOf(value);
    return isSlotSubtype(key) && label !== undefined
      ? [{ key, label: localize(label) }]
      : [];
  });
}

/**
 * A row per facility type dnd5e knows, plus one per subtype only the
 * table has (named by its key), sorted by name.
 */
export function slotTableRows(
  known: readonly FacilityType[],
  table: SlotTable,
): readonly FacilityType[] {
  const keys = new Set(known.map((type) => type.key));
  const extra = Object.keys(table)
    .filter((key) => !keys.has(key))
    .map((key) => ({ key, label: key }));
  return [...known, ...extra].sort((a, b) => a.label.localeCompare(b.label));
}

/** The table's counts as field text, by field name; empty cells left out. */
export function slotTableTexts(
  table: SlotTable,
): Readonly<Record<string, string>> {
  const entries = Object.entries(table).flatMap(([subtype, row]) =>
    SLOT_SIZES.flatMap((size) =>
      SLOT_KINDS.flatMap((kind) => {
        const count = row[size]?.[kind] ?? null;
        return count === null
          ? []
          : [[slotFieldName(subtype, size, kind), String(count)] as const];
      }),
    ),
  );
  return Object.fromEntries(entries);
}

interface FieldName {
  readonly subtype: string;
  readonly size: SlotSize;
  readonly kind: SlotKind;
}

function parseName(name: string): FieldName | undefined {
  const [subtype = "", size, kind, ...rest] = name.split(".");
  const knownSize = SLOT_SIZES.find((s) => s === size);
  const knownKind = SLOT_KINDS.find((k) => k === kind);
  if (rest.length > 0 || !isSlotSubtype(subtype)) return undefined;
  return knownSize && knownKind
    ? { subtype, size: knownSize, kind: knownKind }
    : undefined;
}

interface ParsedField extends FieldName {
  readonly name: string;
  readonly count: number | null | "invalid";
}

/** The typed fields, as cells and the names of the invalid ones. */
export function readSlotFields(fields: readonly SlotField[]): ReadFields {
  const parsed: readonly ParsedField[] = fields.flatMap((field) => {
    const name = parseName(field.name);
    if (!name) return [];
    const count = parseSlotField(field.value, name.kind);
    return [{ ...name, name: field.name, count }];
  });
  const countOf = (subtype: string, size: SlotSize, kind: SlotKind) => {
    const found = parsed.find(
      (p) => p.subtype === subtype && p.size === size && p.kind === kind,
    );
    return typeof found?.count === "number" ? found.count : null;
  };
  const places = parsed.filter(
    (p, i) =>
      parsed.findIndex((q) => q.subtype === p.subtype && q.size === p.size) ===
      i,
  );
  return {
    cells: places.map(({ subtype, size }) => ({
      subtype,
      size,
      hirelings: countOf(subtype, size, "hirelings"),
      defenders: countOf(subtype, size, "defenders"),
    })),
    invalid: parsed.filter((p) => p.count === "invalid").map((p) => p.name),
  };
}
