import { readBastionState, readFacilities } from "./bastion-summary.ts";
import type { ForecastDeps } from "./forecast-read.ts";
import type { SheetInput, SheetRow, SheetView } from "./sheet-bastion-view.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * What the module draws on dnd5e's Bastion tab, read in the entry and
 * handed to the sheet's chunk (docs/PLAN.md 13, item 185): the chunk
 * then reaches no module the GM's chunk also reaches.
 */

export type SheetModelDeps = ForecastDeps & {
  /** dnd5e's facility slots by level; dnd5e's own config when absent. */
  readonly advancement?: () => unknown;
};

/** `CONFIG.DND5E.facilities.advancement`, as dnd5e's tab reads it. */
function liveAdvancement(): unknown {
  const config = (
    globalThis as {
      CONFIG?: { DND5E?: { facilities?: { advancement?: unknown } } };
    }
  ).CONFIG;
  return config?.DND5E?.facilities?.advancement;
}

const facilitiesOf = (character: ActorDocument): FacilityItem[] =>
  character.items.filter(isFacility) as FacilityItem[];

function rowsOf(
  character: ActorDocument,
  steps: ReturnType<typeof readFacilities>,
): SheetRow[] {
  const facilities = facilitiesOf(character);
  return steps.flatMap((step) => {
    const item = facilities.find((f) => f.id === step.id);
    if (!item) return [];
    const { progress } = item.system;
    const size = (item.system as { size?: unknown }).size;
    const progressOf = progress.max
      ? { value: progress.value, max: progress.max }
      : null;
    return [
      {
        facility: step,
        uuid: item.uuid,
        img: (item as { img?: string | null }).img ?? "",
        size: typeof size === "string" ? size : "",
        progress: progressOf,
      },
    ];
  });
}

/** Basic facilities and the special ones that aren't free, as dnd5e counts. */
function chosenOf(character: ActorDocument) {
  const facilities = facilitiesOf(character);
  const free = (f: FacilityItem): boolean =>
    (f.system as { free?: unknown }).free === true;
  return {
    basic: facilities.filter((f) => f.system.type.value === "basic").length,
    special: facilities.filter(
      (f) => f.system.type.value === "special" && !free(f),
    ).length,
  };
}

export function readSheetInput(
  character: ActorDocument,
  view: SheetView,
  deps: SheetModelDeps,
): SheetInput {
  const state = readBastionState(character, deps);
  const steps = state?.facilities ?? readFacilities(character, deps);
  return {
    name: character.name,
    days: deps.port.turnDays(),
    ...view,
    level: character.system.details?.level ?? 0,
    chosen: chosenOf(character),
    advancement: (deps.advancement ?? liveAdvancement)(),
    rows: rowsOf(character, steps),
    ...(state ? { state } : {}),
  };
}
