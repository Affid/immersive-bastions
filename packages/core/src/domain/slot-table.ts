/**
 * The slot table (docs/PLAN.md, 8.4): hireling and defender
 * slots by facility subtype and size, applied when a facility is
 * enlarged, since dnd5e changes only its size. A null count keeps the
 * room's own. The GM edits the table, so it is read with limits.
 */

export type SlotSize = "roomy" | "vast";
export const SLOT_SIZES: readonly SlotSize[] = ["roomy", "vast"];

export interface SlotCell {
  /** Null keeps the room's count. */
  readonly hirelings: number | null;
  readonly defenders: number | null;
}

/** By dnd5e facility subtype, then size. */
export type SlotTable = Readonly<
  Record<string, Readonly<Partial<Record<SlotSize, SlotCell>>>>
>;

export type SlotKind = keyof SlotCell;

/** The module's cap on a room's hirelings. */
export const MAX_HIRELING_SLOTS = 12;
/** A Vast Barrack's defenders, the most any facility in the rules has. */
export const MAX_DEFENDER_SLOTS = 25;
export const MAX_SLOT_TABLE_ROWS = 64;

const MAX_BY_KIND: Readonly<Record<SlotKind, number>> = {
  hirelings: MAX_HIRELING_SLOTS,
  defenders: MAX_DEFENDER_SLOTS,
};

/** Subtype keys as dnd5e writes them: `warRoom`, `pub`. */
const SUBTYPE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/** Whether a table can store this facility subtype key. */
export const isSlotSubtype = (key: string): boolean => SUBTYPE.test(key);

const cell = (hirelings: number | null, defenders: number | null): SlotCell =>
  Object.freeze({ hirelings, defenders });

const row = (roomy: SlotCell, vast: SlotCell) => Object.freeze({ roomy, vast });

/** The rules' numbers; every other facility keeps its own counts. */
export const RULES_SLOT_TABLE: SlotTable = Object.freeze({
  archive: row(cell(1, null), cell(1, null)),
  barrack: row(cell(1, 12), cell(1, 25)),
  garden: row(cell(1, null), cell(2, null)),
  pub: row(cell(1, null), cell(4, null)),
  stable: row(cell(1, null), cell(1, null)),
  workshop: row(cell(3, null), cell(5, null)),
});

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isSize = (value: string): value is SlotSize =>
  SLOT_SIZES.some((size) => size === value);

function readCount(raw: unknown, kind: SlotKind): number | null {
  return typeof raw === "number" &&
    Number.isInteger(raw) &&
    raw >= 0 &&
    raw <= MAX_BY_KIND[kind]
    ? raw
    : null;
}

type SlotRow = SlotTable[string];

function readRow(raw: Readonly<Record<string, unknown>>): SlotRow {
  const cells = SLOT_SIZES.flatMap((size) => {
    const value = Object.hasOwn(raw, size) ? raw[size] : undefined;
    if (!isRecord(value)) return [];
    const read = cell(
      readCount(value.hirelings, "hirelings"),
      readCount(value.defenders, "defenders"),
    );
    return [[size, read] as const];
  });
  return Object.fromEntries(cells);
}

/**
 * A stored table, checked; undefined when there is none, so the caller
 * uses the rules'. A count out of its range reads as null, and a cell or
 * row of nulls is kept: it says "keep the room's count".
 */
export function readSlotTable(raw: unknown): SlotTable | undefined {
  if (!isRecord(raw)) return undefined;
  const rows = Object.entries(raw)
    .flatMap(([key, value]) =>
      isSlotSubtype(key) && isRecord(value) ? [[key, value] as const] : [],
    )
    .slice(0, MAX_SLOT_TABLE_ROWS)
    .map(([key, value]) => [key, readRow(value)] as const);
  return Object.fromEntries(rows);
}

export interface SlotCounts {
  readonly hirelings: number | null;
  readonly defenders: number | null;
}

export interface SlotRaise {
  readonly hirelings?: number;
  readonly defenders?: number;
}

/**
 * The slots a facility enlarged to `size` should have: each count the
 * table gives that is above the room's current one. Never lower.
 */
export function slotsAfterEnlarge(
  table: SlotTable,
  subtype: string,
  size: string,
  current: SlotCounts,
): SlotRaise {
  if (!Object.hasOwn(table, subtype) || !isSize(size)) return {};
  const target = table[subtype]?.[size];
  if (!target) return {};
  const raise = (kind: SlotKind) => {
    const want = target[kind];
    return want !== null && want > (current[kind] ?? 0) ? { [kind]: want } : {};
  };
  return { ...raise("hirelings"), ...raise("defenders") };
}

/** A count typed in the GM's window: empty keeps the room's count. */
export function parseSlotField(
  text: string,
  kind: SlotKind,
): number | null | "invalid" {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/^\d{1,3}$/.test(trimmed)) return "invalid";
  return readCount(Number(trimmed), kind) ?? "invalid";
}

export interface SlotTableCell extends SlotCounts {
  readonly subtype: string;
  readonly size: SlotSize;
}

/** The table the GM's window saves: no empty cells, no empty rows. */
export function slotTableFromCells(cells: readonly SlotTableCell[]): SlotTable {
  return cells
    .filter((c) => c.hirelings !== null || c.defenders !== null)
    .reduce<SlotTable>(
      (table, c) => ({
        ...table,
        [c.subtype]: {
          ...(Object.hasOwn(table, c.subtype) ? table[c.subtype] : {}),
          [c.size]: cell(c.hirelings, c.defenders),
        },
      }),
      {},
    );
}
