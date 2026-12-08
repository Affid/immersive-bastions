import { MODULE_ID } from "../constants.ts";
import {
  CHANGE_DAYS,
  GARDEN_TYPES,
  changeGarden,
  gardenSlots,
  readGardenChange,
  readGardenTypes,
  type GardenChange,
} from "../domain/modes.ts";
import { GARDEN } from "../domain/room-crafts.ts";
import type { HookBus } from "./completions.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import { facilityOf, isReplaying } from "./orders.ts";
import type { FoundryPort } from "./port.ts";
import { issueNoted, takePass, type RecruitActivity } from "./recruit-issue.ts";
import type { ResearchAskDeps } from "./research-ask.ts";
import { gardenTypesOf } from "./room-craft-check.ts";
import type { FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * A Garden's Change order asks the new type first (M6 part 4, choice 4):
 * dnd5e's own use is stopped, the dialog loads from the `outcome-ask`
 * chunk, the order is issued as the recruit pickers do, and once it is
 * saved the type changes at once; the 21 days only keep the room busy.
 */
export interface GardenQuestion {
  readonly room: string;
  /** The Garden's types now, one per garden (two when Vast). */
  readonly types: readonly string[];
  readonly slots: number;
  /** The types to choose from, so the dialog's chunk needs no rules. */
  readonly options: readonly string[];
}

/**
 * Sets the Garden's new type once its Change order is saved, keeping the
 * types before for a cancel, in one update.
 */
export async function applyGardenChange(
  facility: FacilityItem,
  change: GardenChange,
): Promise<void> {
  const types = gardenTypesOf(facility);
  // A queued Change for a garden not picked yet fills the next one.
  const slot = Math.min(change.slot, types.length);
  const next = changeGarden(
    types,
    slot,
    change.type,
    facility.system.size ?? "",
  );
  const flags = `flags.${MODULE_ID}`;
  await facility.update({
    ...(next
      ? {
          [`${flags}.${FLAG.gardenTypes}`]: next,
          [`${flags}.${FLAG.gardenBefore}`]: types,
        }
      : {}),
    [`${flags}.${FLAG.gardenChange}`]: deletion(),
  });
}

/** A Garden's types before its Change: as they are until it applies. */
export function typesBefore(
  facility: FacilityItem,
  order: string,
): readonly string[] | undefined {
  if (!changesGarden(facility, order)) return undefined;
  if (flag(facility, FLAG.gardenChange) !== undefined)
    return gardenTypesOf(facility);
  const size = facility.system.size ?? "";
  return readGardenTypes(flag(facility, FLAG.gardenBefore), size);
}

/**
 * The question for the room: a Vast Garden offers its second garden only
 * once the first has a type, so every answer can be applied.
 */
export function gardenQuestion(facility: FacilityItem): GardenQuestion {
  const types = gardenTypesOf(facility);
  const slots = gardenSlots(facility.system.size ?? "");
  return {
    room: facility.name,
    types,
    slots: Math.min(slots, types.length + 1),
    options: GARDEN_TYPES,
  };
}

/** Whether the order is a Garden's Change, which asks its new type. */
export function changesGarden(facility: FacilityItem, order: string): boolean {
  return order === "change" && roomKind(facility) === GARDEN;
}

/** Facilities whose question is open, so a double click asks once. */
const asking = new Set<string>();

async function askAndIssue(
  activity: RecruitActivity,
  facility: FacilityItem,
  deps: ResearchAskDeps,
): Promise<void> {
  const ask = await deps.outcomeAsk();
  const picked = readGardenChange(
    await ask.askGarden(gardenQuestion(facility), deps.port),
  );
  if (!picked) return;
  const used = await issueNoted(
    activity,
    facility,
    FLAG.gardenChange,
    picked,
    { days: CHANGE_DAYS, gold: 0 },
    deps.port,
  );
  if (used) await applyGardenChange(facility, picked);
}

/** Stops a Garden's Change order to ask the new type first. */
export function installGardenAsk(hooks: HookBus, deps: ResearchAskDeps): void {
  hooks.on(
    "dnd5e.preUseActivity",
    (
      activity: RecruitActivity,
      _usage: unknown,
      dialog?: { readonly configure?: boolean },
    ) => {
      const facility = facilityOf(activity);
      if (!facility || !changesGarden(facility, activity.order ?? ""))
        return undefined;
      // A use without dnd5e's dialog (a macro) changes no type.
      if (dialog?.configure === false) return undefined;
      // A run replays a queued Change and writes its type itself.
      if (takePass(facility) || isReplaying(facility.uuid)) return undefined;
      if (asking.has(facility.uuid)) return false;
      asking.add(facility.uuid);
      askAndIssue(activity, facility, deps)
        .catch(deps.onError)
        .finally(() => asking.delete(facility.uuid));
      return false;
    },
  );
}

/** The label of a queued Change: the new type, and which garden. */
export function gardenLabel(change: GardenChange, port: FoundryPort): string {
  return port.localize(`${MODULE_ID}.garden.queued`, {
    type: port.localize(`${MODULE_ID}.modes.garden.${change.type}`),
    garden: String(change.slot + 1),
  });
}
