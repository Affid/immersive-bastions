import type { TurnLogEntry } from "./turn-log.ts";
import type { Blocker } from "./turn-plan.ts";
import type { Coins, FieldChange, Json, UndoRecord } from "./turn-undo.ts";

/**
 * What the console's preview and the undo card say (docs/PLAN-REVERT.md
 * 3.8): a line per thing undone and per thing that blocks the undo, as a
 * language key and its values; the window puts them into words.
 */

export type LineIcon =
  "facility" | "storage" | "coins" | "staff" | "event" | "turn" | "record";

export interface UndoLine {
  readonly icon: LineIcon;
  /** Under `immersive-bastions.revert.line.` or `.block.`. */
  readonly key: string;
  /** `order` holds dnd5e's order key, put into words by the window. */
  readonly data: Readonly<Record<string, string>>;
}

/** Names the record doesn't keep, read from the world now. */
export interface LineNames {
  readonly character: string;
  /** A facility's name by id. */
  facility(id: string): string;
  /** An item's name by its document key. */
  item(doc: string): string;
  /** A staff actor's name by its document key. */
  staff(doc: string): string;
}

const FLAGS = "flags.immersive-bastions.";

const line = (
  icon: LineIcon,
  key: string,
  data: Record<string, string> = {},
): UndoLine => ({ icon, key, data });

const isRec = (v: unknown): v is Readonly<Record<string, Json>> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const count = (v: Json | undefined): number =>
  Array.isArray(v) ? v.length : 0;

const nameOf = (look: Json): string =>
  isRec(look) && typeof look.name === "string" ? look.name : "";

function byDoc(fields: readonly FieldChange[], prefix: string) {
  const groups = new Map<string, FieldChange[]>();
  for (const f of fields.filter((c) => c.doc.startsWith(prefix)))
    groups.set(f.doc, [...(groups.get(f.doc) ?? []), f]);
  return groups;
}

function orderLine(name: string, get: (p: string) => FieldChange | undefined) {
  const order = get("system.progress.order")?.before;
  const days = get("system.progress.value")?.before;
  const max = get("system.progress.max")?.before;
  if (typeof order === "string" && order !== "")
    return line("facility", "order", {
      facility: name,
      order,
      days: typeof days === "number" ? String(days) : "0",
      max: typeof max === "number" ? String(max) : "",
    });
  return typeof days === "number"
    ? line("facility", "progress", { facility: name, days: String(days) })
    : undefined;
}

function staffCountLine(
  name: string,
  what: "defenders" | "hirelings",
  change: FieldChange | undefined,
): UndoLine | undefined {
  if (!change) return undefined;
  const more = count(change.after) - count(change.before);
  if (more === 0) return undefined;
  const key = `${what}${more > 0 ? "Out" : "Back"}`;
  return line("staff", key, { facility: name, count: String(Math.abs(more)) });
}

function oneFacility(
  name: string,
  changes: readonly FieldChange[],
): UndoLine[] {
  const get = (p: string) => changes.find((c) => c.path === p);
  const disabled = get("system.disabled")?.before;
  const built = get("system.building.built")?.before;
  const unsettled = get(`${FLAGS}unsettled`);
  const lines = [
    orderLine(name, get),
    unsettled
      ? line("facility", unsettled.before ? "unsettled" : "settled", {
          facility: name,
        })
      : undefined,
    typeof disabled === "boolean"
      ? line("facility", disabled ? "shut" : "open", { facility: name })
      : undefined,
    built === false
      ? line("facility", "unbuilt", { facility: name })
      : undefined,
    get("system.size")
      ? line("facility", "size", { facility: name })
      : undefined,
    staffCountLine(name, "defenders", get("system.defenders.value")),
    staffCountLine(name, "hirelings", get("system.hirelings.value")),
  ].filter((l): l is UndoLine => l !== undefined);
  return lines.length > 0
    ? lines
    : [line("facility", "changed", { facility: name })];
}

function facilityLines(record: UndoRecord, names: LineNames): UndoLine[] {
  return [...byDoc(record.fields, "facility:")].flatMap(([doc, changes]) =>
    oneFacility(names.facility(doc.slice("facility:".length)), changes),
  );
}

function madeLines(record: UndoRecord, names: LineNames): UndoLine[] {
  return record.made.map(({ doc, look }) => {
    const name = nameOf(look);
    const quantity =
      isRec(look) && typeof look.quantity === "number" ? look.quantity : 1;
    if (doc.startsWith("item:bastion:"))
      return line("storage", "stored", { name, count: String(quantity) });
    if (doc.startsWith("item:"))
      return line("storage", "carried", {
        name,
        count: String(quantity),
        character: names.character,
      });
    if (doc.startsWith("staff:")) return line("staff", "staffOut", { name });
    if (doc.startsWith("effect:")) return line("record", "effectOut", { name });
    return line("record", "pageOut");
  });
}

function quantityLines(record: UndoRecord, names: LineNames): UndoLine[] {
  return record.fields.flatMap((f) =>
    f.doc.startsWith("item:") && typeof f.before === "number"
      ? [
          line("storage", "quantity", {
            name: names.item(f.doc),
            count: String(f.before),
          }),
        ]
      : [],
  );
}

function staffFieldLines(record: UndoRecord, names: LineNames): UndoLine[] {
  return [...byDoc(record.fields, "staff:")].map(([doc, changes]) => {
    const dead = changes.some(
      (c) => c.path === `${FLAGS}status` && c.after === "dead",
    );
    return line("staff", dead ? "staffBack" : "staffReset", {
      name: names.staff(doc),
    });
  });
}

const CP: Readonly<Record<keyof Coins, number>> = {
  pp: 1000,
  gp: 100,
  ep: 50,
  sp: 10,
  cp: 1,
};
const copper = (c: Coins): number =>
  (Object.keys(CP) as (keyof Coins)[]).reduce((s, k) => s + c[k] * CP[k], 0);

function coinLines(record: UndoRecord, names: LineNames): UndoLine[] {
  return record.coins.flatMap((c) => {
    const moved = copper(c.after) - copper(c.before);
    const gold = String(Math.round(Math.abs(moved) / 100));
    if (moved === 0) return [];
    const way = moved > 0 ? "Out" : "In";
    return c.doc === "bastion"
      ? [line("coins", `purse${way}`, { gold })]
      : [line("coins", `coins${way}`, { gold, character: names.character })];
  });
}

/** The bastion's records the GM would want to hear about. */
const RECORDS: Readonly<Record<string, string>> = {
  ledger: "ledger",
  eventChoices: "choices",
  researchRequests: "waiting",
  trainings: "waiting",
  gifts: "waiting",
  theater: "waiting",
  lockedResults: "locked",
  guests: "guests",
  visits: "visits",
  departed: "departed",
  meditation: "meditation",
  undeadReturns: "returns",
  study: "study",
};

/** Records named as a whole, without a count of entries in or out. */
const WHOLE: ReadonlySet<string> = new Set([
  "guests",
  "visits",
  "departed",
  "meditation",
  "returns",
  "study",
]);

/** How many entries of a record a change adds or removes. */
function entries(change: FieldChange, depth: number): number {
  if (depth > 2) return 1;
  const side = change.after ?? change.before;
  return isRec(side) ? Object.keys(side).length : 1;
}

function recordLines(record: UndoRecord): UndoLine[] {
  const tally = new Map<string, number>();
  for (const f of record.fields.filter((c) => c.doc === "bastion")) {
    const [key = "", ...rest] = f.path.slice(FLAGS.length).split(".");
    const kind = RECORDS[key];
    if (!kind) continue;
    const way =
      f.before === undefined
        ? "Out"
        : f.after === undefined
          ? "Back"
          : "Changed";
    const name = WHOLE.has(kind) ? kind : `${kind}${way}`;
    tally.set(name, (tally.get(name) ?? 0) + entries(f, rest.length + 1));
  }
  return [...tally].map(([key, n]) =>
    line("record", key, { count: String(n) }),
  );
}

function turnLines(entry: TurnLogEntry, record: UndoRecord): UndoLine[] {
  const gm = (path: string) =>
    record.fields.find((f) => f.doc === "gm" && f.path === path);
  const turn = gm("turn")?.before;
  const idle = gm("idleTurns")?.before;
  const travel = record.fields.some(
    (f) => f.path === `${FLAGS}turnRecord.travel` && f.before === true,
  );
  return [
    ...(entry.event ? [line("event", "event", { event: entry.event })] : []),
    ...(travel ? [line("turn", "travel")] : []),
    ...(record.cards.length > 0 ? [line("record", "card")] : []),
    ...(typeof idle === "number"
      ? [line("turn", "neglect", { count: String(idle) })]
      : []),
    ...(typeof turn === "number"
      ? [line("turn", "turn", { turn: String(turn) })]
      : []),
  ];
}

const unique = (lines: readonly UndoLine[]): UndoLine[] => {
  const seen = new Set<string>();
  return lines.filter((l) => {
    const key = `${l.key} ${JSON.stringify(l.data)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** What undoing the turn puts back, a line each. */
export function undoLines(
  entry: TurnLogEntry,
  record: UndoRecord,
  names: LineNames,
): UndoLine[] {
  return unique([
    ...facilityLines(record, names),
    ...madeLines(record, names),
    ...quantityLines(record, names),
    ...staffFieldLines(record, names),
    ...coinLines(record, names),
    ...recordLines(record),
    ...turnLines(entry, record),
  ]);
}

/**
 * The lines the owners may read: a Bastion Event held for the GM isn't
 * named to them, nor its waiting choice (docs/PLAN.md 8.7).
 */
export function ownersLines(
  lines: readonly UndoLine[],
  entry: TurnLogEntry,
): UndoLine[] {
  if (!entry.held) return [...lines];
  return lines.filter((l) => l.key !== "event" && !l.key.startsWith("choices"));
}

function madeName(record: UndoRecord, doc: string): string {
  return nameOf(record.made.find((m) => m.doc === doc)?.look ?? null);
}

function fieldBlocker(b: Blocker, names: LineNames): UndoLine {
  const path = b.path ?? "";
  if (b.doc === "gm") return line("turn", "turnChanged");
  if (b.doc === "bastion") {
    if (path.startsWith(`${FLAGS}ledger`))
      return line("record", "ledgerChanged");
    if (path.startsWith(`${FLAGS}eventChoices`))
      return line("record", "choiceAnswered");
    return line("record", "recordsChanged");
  }
  if (b.doc.startsWith("facility:")) {
    const facility = names.facility(b.doc.slice("facility:".length));
    const key = path.startsWith("system.progress")
      ? "facilityOrder"
      : "facilityChanged";
    return line("facility", key, { facility });
  }
  if (b.doc.startsWith("item:"))
    return line("storage", "itemChanged", { name: names.item(b.doc) });
  return line("staff", "staffChanged", { name: names.staff(b.doc) });
}

function docBlocker(
  b: Blocker,
  record: UndoRecord,
  names: LineNames,
): UndoLine {
  const name = madeName(record, b.doc);
  const gone = b.kind === "gone";
  if (b.doc.startsWith("facility:"))
    return line("facility", "facilityGone", {
      facility: names.facility(b.doc.slice("facility:".length)),
    });
  if (b.doc.startsWith("item:"))
    return line("storage", gone ? "itemGone" : "itemChanged", {
      name: name || names.item(b.doc),
    });
  if (b.doc.startsWith("staff:"))
    return line("staff", gone ? "staffGone" : "staffChanged", {
      name: name || names.staff(b.doc),
    });
  if (b.doc.startsWith("effect:"))
    return line("record", "effectChanged", { name });
  return line("record", "pageChanged");
}

/** What keeps the undo from running, a line each. */
export function blockerLines(
  blockers: readonly Blocker[],
  record: UndoRecord,
  names: LineNames,
): UndoLine[] {
  return unique(
    blockers.map((b) => {
      if (b.kind === "coins")
        return b.doc === "bastion"
          ? line("coins", "purseSpent")
          : line("coins", "coinsSpent", { character: names.character });
      if (b.kind === "claimed") return line("record", "claimed");
      if (b.kind === "changed" && b.path !== undefined)
        return fieldBlocker(b, names);
      return docBlocker(b, record, names);
    }),
  );
}
