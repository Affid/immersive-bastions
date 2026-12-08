import { findBastionActor } from "./bastion-actor.ts";
import { readBastionState } from "./bastion-summary.ts";
import { readSlotInput } from "./facility-slots-read.ts";
import { readForecast, type ForecastDeps } from "./forecast-read.ts";
import { outcomeText } from "./outcome-text.ts";
import { holdOf } from "./room-store.ts";
import { facilityRoomState } from "./rooms.ts";
import { tradeLines } from "./trade-text.ts";
import type {
  SheetInput,
  SheetStaff,
  SheetTile,
  SheetView,
} from "./sheet-bastion-view.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * What the module draws on dnd5e's Bastion tab, read in the entry and
 * handed to the sheet's chunk (docs/PLAN.md 13, item 185): the chunk
 * then reaches no module the GM's chunk also reaches. The end of the
 * turn is put in words here, from the forecast the Facilities tab uses.
 */

export type SheetModelDeps = ForecastDeps & {
  /** dnd5e's facility slots by level; dnd5e's own config when absent. */
  readonly advancement?: () => unknown;
};

const facilitiesOf = (character: ActorDocument): FacilityItem[] =>
  character.items.filter(isFacility) as FacilityItem[];

function readTiles(
  character: ActorDocument,
  deps: SheetModelDeps,
): readonly SheetTile[] {
  const forecast = readForecast(character, deps);
  const bastion = findBastionActor(character, deps.port);
  const l = (key: string, data?: Readonly<Record<string, string>>): string =>
    deps.port.localize(key, data);
  return facilitiesOf(character).map((facility) => {
    const state = facilityRoomState(facility, deps.port);
    const room = forecast?.rooms.find((r) => r.id === facility.id);
    const { progress } = facility.system;
    const held = holdOf(bastion, facility.id) !== undefined;
    const trade = tradeLines(facility.system, l);
    return {
      id: facility.id,
      name: facility.name,
      img: (facility as { img?: string | null }).img ?? "",
      special: facility.system.type.value === "special",
      status: state.status,
      ...(held ? { held } : {}),
      progress: state.order
        ? { value: progress.value, max: progress.max ?? 0 }
        : null,
      outcome: room ? outcomeText(room.outcome, l) : "",
      ...(trade.length > 0 ? { trade } : {}),
    };
  });
}

/** Hirelings and defenders over all the character's facilities. */
function readStaff(character: ActorDocument): SheetStaff {
  const facilities = facilitiesOf(character);
  const sum = (count: (f: FacilityItem) => number): number =>
    facilities.reduce((total, f) => total + count(f), 0);
  return {
    hirelings: sum((f) => f.system.hirelings?.value.length ?? 0),
    defenders: sum((f) => f.system.defenders?.value.length ?? 0),
  };
}

export function readSheetInput(
  character: ActorDocument,
  view: SheetView,
  deps: SheetModelDeps,
): SheetInput {
  const state = readBastionState(character, deps);
  return {
    name: character.name,
    days: deps.port.turnDays(),
    ...view,
    ...readSlotInput(character, deps.advancement),
    tiles: readTiles(character, deps),
    staff: readStaff(character),
    ...(state ? { state } : {}),
  };
}
