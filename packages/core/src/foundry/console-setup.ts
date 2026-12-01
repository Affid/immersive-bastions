import type {
  SetupFacts,
  SetupFix,
  EventTableFacts,
} from "../domain/setup-check.ts";

/**
 * What the Turn Console's setup checklist reads and does (docs/PLAN-GM.md
 * 3.2), in the console's own chunk. The facts come from a source the live
 * side fills from Foundry and dnd5e; tests give a plain one.
 */

/** An Item compendium, as far as the checklist cares. */
export interface PackFacts {
  /** Its package's title and its own, "Dungeon Master's Guide: Bastions". */
  readonly name: string;
  /** Its index holds facility items. */
  readonly facilities: boolean;
  /** dnd5e's Compendium Browser uses it. */
  readonly browsed: boolean;
  /** The Player role can open it. */
  readonly playersOpen: boolean;
}

export interface SetupSource {
  readonly bastionsOn: () => boolean;
  readonly calendar: () => boolean;
  readonly turnDays: () => number;
  readonly itemPacks: () => readonly PackFacts[];
  readonly worldFacilities: () => boolean;
  /** The DMG module is installed but not active. */
  readonly dmgOff: () => boolean;
  /** The module's events table setting: a uuid, or empty. */
  readonly eventTable: () => string;
  readonly confirmEvents: () => boolean;
  /** The table's name when the uuid names a RollTable; undefined if not. */
  readonly tableName: (uuid: string) => Promise<string | undefined>;
}

/** What the console window uses: the facts, Done, and the fixes. */
export interface ConsoleSetupDeps {
  readonly facts: () => Promise<SetupFacts>;
  /** A GM pressed Done. */
  readonly done: () => boolean;
  readonly finish: () => Promise<unknown>;
  readonly fix: (fix: SetupFix) => Promise<unknown>;
  /** Opens a character's sheet on dnd5e's Bastion tab. */
  readonly openSheet: (characterUuid: string) => Promise<unknown>;
}

async function eventTableFacts(src: SetupSource): Promise<EventTableFacts> {
  const uuid = src.eventTable();
  if (!uuid) return { kind: "own" };
  const name = await src.tableName(uuid).catch(() => undefined);
  return name === undefined ? { kind: "missing" } : { kind: "table", name };
}

const namesOf = (packs: readonly PackFacts[]): readonly string[] =>
  packs.map((p) => p.name);

export async function readSetupFacts(src: SetupSource): Promise<SetupFacts> {
  const withFacilities = src.itemPacks().filter((p) => p.facilities);
  const browsed = withFacilities.filter((p) => p.browsed);
  return {
    bastionsOn: src.bastionsOn(),
    turnDays: src.turnDays(),
    calendar: src.calendar(),
    facilities: {
      open: namesOf(browsed.filter((p) => p.playersOpen)),
      hidden: namesOf(browsed.filter((p) => !p.playersOpen)),
      excluded: namesOf(withFacilities.filter((p) => !p.browsed)),
      worldItems: src.worldFacilities(),
      dmgOff: src.dmgOff(),
    },
    eventTable: await eventTableFacts(src),
    confirmEvents: src.confirmEvents(),
  };
}
