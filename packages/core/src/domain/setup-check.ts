/**
 * The Turn Console's setup checklist (docs/PLAN.md 8.1): facts about
 * the world in, a line per thing a GM sets up out, each with its state and
 * the fixes the console offers. Framework-free; the console reads the
 * facts and draws the lines.
 */

/** Ready; works, but not as set ("Check"); or needs doing ("To do"). */
export type SetupState = "ready" | "check" | "todo";

/** What a fix button does; the console knows how. */
export const SETUP_FIXES = [
  "bastionConfig",
  "calendarConfig",
  "packSources",
  "manageModules",
  "createFacility",
  "makeFacilities",
  "moduleSettings",
  "ownRoll",
  "confirmOff",
  "confirmOn",
] as const;

export type SetupFix = (typeof SETUP_FIXES)[number];

/** A fix the checklist offers, as a button's data names it. */
export const isSetupFix = (value: unknown): value is SetupFix =>
  SETUP_FIXES.some((fix) => fix === value);

export type SetupKey =
  "bastions" | "turns" | "facilities" | "events" | "confirm";

/** Where facility items can come from. */
export interface FacilityFacts {
  /** Item compendiums with facilities that dnd5e's browser uses and players can open. */
  readonly open: readonly string[];
  /** Those players can't open. */
  readonly hidden: readonly string[];
  /** Those dnd5e's browser leaves out. */
  readonly excluded: readonly string[];
  /** The world has facility items of its own. */
  readonly worldItems: boolean;
  /** The DMG module is installed but not active. */
  readonly dmgOff: boolean;
}

/** The module's events table: none set, one that loads, or one that doesn't. */
export type EventTableFacts =
  | { readonly kind: "own" }
  | { readonly kind: "table"; readonly name: string }
  | { readonly kind: "missing" };

export interface SetupFacts {
  readonly bastionsOn: boolean;
  readonly turnDays: number;
  readonly calendar: boolean;
  readonly facilities: FacilityFacts;
  readonly eventTable: EventTableFacts;
  readonly confirmEvents: boolean;
}

export interface SetupLine {
  readonly key: SetupKey;
  readonly state: SetupState;
  /** The text's key under the line's own. */
  readonly message: string;
  readonly data: Readonly<Record<string, string>>;
  readonly fixes: readonly SetupFix[];
}

export interface SetupCheck {
  readonly lines: readonly SetupLine[];
  /** How many lines are ready. */
  readonly ready: number;
  /** No line is To do, so a GM may press Done. */
  readonly canFinish: boolean;
}

/** The most compendium names a line lists. */
const MAX_NAMES = 3;

const names = (list: readonly string[]): Record<string, string> => ({
  names: list.slice(0, MAX_NAMES).join(", "),
});

const line = (
  key: SetupKey,
  state: SetupState,
  message: string,
  fixes: readonly SetupFix[] = [],
  data: Readonly<Record<string, string>> = {},
): SetupLine => ({ key, state, message, data, fixes });

function facilitiesLine(f: FacilityFacts): SetupLine {
  const key = "facilities";
  if (f.open.length > 0) return line(key, "ready", "found", [], names(f.open));
  if (f.excluded.length > 0)
    return line(key, "todo", "excluded", ["packSources"], names(f.excluded));
  if (f.hidden.length > 0)
    return line(key, "check", "hidden", [], names(f.hidden));
  if (f.dmgOff) return line(key, "todo", "dmgOff", ["manageModules"]);
  if (f.worldItems) return line(key, "check", "worldOnly", ["makeFacilities"]);
  return line(key, "todo", "none", ["makeFacilities", "createFacility"]);
}

function eventsLine(table: EventTableFacts): SetupLine {
  if (table.kind === "missing")
    return line("events", "check", "missing", ["moduleSettings", "ownRoll"]);
  if (table.kind === "own") return line("events", "ready", "own");
  return line("events", "ready", "table", [], { name: table.name });
}

export function checkSetup(facts: SetupFacts): SetupCheck {
  const lines = [
    facts.bastionsOn
      ? line("bastions", "ready", "on", ["bastionConfig"])
      : line("bastions", "todo", "off", ["bastionConfig"]),
    line(
      "turns",
      "ready",
      facts.calendar ? "calendar" : "manual",
      ["bastionConfig", "calendarConfig"],
      { days: String(facts.turnDays) },
    ),
    facilitiesLine(facts.facilities),
    eventsLine(facts.eventTable),
    facts.confirmEvents
      ? line("confirm", "ready", "on", ["confirmOff"])
      : line("confirm", "ready", "off", ["confirmOn"]),
  ];
  return {
    lines,
    ready: lines.filter((l) => l.state === "ready").length,
    canFinish: lines.every((l) => l.state !== "todo"),
  };
}

/** The checklist shows until a GM finished it, and again while a line is To do. */
export function setupShown(check: SetupCheck, done: boolean): boolean {
  return !done || !check.canFinish;
}
