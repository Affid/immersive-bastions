import { MODULE_ID } from "../constants.ts";
import type { MagicCategory } from "../domain/caps.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { roomsHtml, type RoomCard } from "./bastion-rooms-view.ts";
import type { TabPart } from "./bastion-window.ts";
import type { CategoryItem } from "./categories.ts";
import { outcomeText } from "./outcome-text.ts";
import { flag, FLAG, readBastionVisits } from "./flags.ts";
import { readForecast } from "./forecast-read.ts";
import { planPanelHtml, planState, wirePlan } from "./plan-panel.ts";
import { orderActivities } from "./queue-order.ts";
import { facilityRoomState } from "./rooms.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { Redraws } from "./turn-panel.ts";
import {
  isFacility,
  type ActorDocument,
  type FacilityItem,
  type ItemDocument,
} from "./types.ts";

/**
 * The Bastion window's Rooms tab (docs/PLAN.md 8.9): a card per
 * room, then the week plan, moved off dnd5e's Bastion tab. Orders go
 * through dnd5e's own use of the facility's activity, as on the sheet.
 */

export type RoomsDeps = TurnDeps & {
  /** The crafting limits' item categories, for queued craft orders. */
  readonly categoryOf: (item: CategoryItem) => MagicCategory | undefined;
  /** The scenes' regions linked to a facility. */
  readonly boundRegions: (
    facilityUuid: string,
  ) => readonly { readonly uuid: string; readonly scene: string }[];
  /** Opens a room's presets for a GM. */
  readonly openPresets?: (regionUuid: string) => unknown;
};

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

interface Usable {
  use?(): Promise<unknown>;
}

const facilitiesOf = (character: ActorDocument): FacilityItem[] =>
  character.items.filter(isFacility) as FacilityItem[];

function containerOf(
  character: ActorDocument,
  facility: FacilityItem,
  deps: RoomsDeps,
):
  (ItemDocument & { sheet?: { render(force: boolean): unknown } }) | undefined {
  const bastion = findBastionActor(character, deps.port);
  return bastion?.items.find((i) => flag(i, FLAG.facility) === facility.uuid);
}

function readCards(
  character: ActorDocument,
  deps: RoomsDeps,
  l: Localize,
): readonly RoomCard[] {
  const forecast = readForecast(character, deps);
  const bastion = findBastionActor(character, deps.port);
  const visits = bastion ? readBastionVisits(bastion) : {};
  return facilitiesOf(character).map((facility) => {
    const state = facilityRoomState(facility, deps.port);
    const { progress, hirelings, defenders } = facility.system;
    const room = forecast?.rooms.find((r) => r.id === facility.id);
    const visit = visits[facility.id];
    return {
      id: facility.id,
      name: facility.name,
      status: state.status,
      order: state.order,
      outcome: room ? outcomeText(room.outcome, l) : "",
      progress: state.order
        ? { value: progress.value, max: progress.max ?? 0 }
        : null,
      daysLeft: state.daysLeft,
      hirelings: {
        count: hirelings?.value.length ?? 0,
        max: hirelings?.max ?? 0,
      },
      defenders: defenders?.value.length ?? 0,
      orders: orderActivities(facility),
      regions: deps.boundRegions(facility.uuid),
      storage: containerOf(character, facility, deps) !== undefined,
      ...(visit ? { visitDays: visit.daysLeft } : {}),
    };
  });
}

function issue(
  character: ActorDocument,
  key: string,
  app: Redraws,
  deps: RoomsDeps,
): void {
  const [roomId, activityId] = key.split(":");
  const facility = character.items.get(roomId ?? "");
  if (!isFacility(facility) || !activityId) return;
  const activities = (
    facility.system as { activities?: { get(id: string): Usable | undefined } }
  ).activities;
  const activity = activities?.get(activityId);
  activity
    ?.use?.()
    .then(() => app.render())
    .catch(deps.onError);
}

function openStorage(
  character: ActorDocument,
  roomId: string,
  deps: RoomsDeps,
) {
  const facility = character.items.get(roomId);
  if (!isFacility(facility)) return;
  containerOf(character, facility, deps)?.sheet?.render(true);
}

/** One click handler for the room cards' buttons. */
function wireCards(
  panel: Element,
  app: Redraws,
  character: ActorDocument,
  deps: RoomsDeps,
): void {
  panel.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest<HTMLElement>(
      "[data-ib-room-storage], [data-ib-room-order], [data-ib-room-presets]",
    );
    const data = button?.dataset ?? {};
    if (data.ibRoomStorage) openStorage(character, data.ibRoomStorage, deps);
    else if (data.ibRoomOrder) issue(character, data.ibRoomOrder, app, deps);
    else if (data.ibRoomPresets) deps.openPresets?.(data.ibRoomPresets);
  });
}

export const roomsPart: TabPart<RoomsDeps> = {
  tab: "rooms",
  html: (character, deps, l) =>
    [
      roomsHtml(
        readCards(character, deps, l),
        { canManage: deps.canManage(character), isGM: deps.isGM() },
        l,
      ),
      planPanelHtml(planState(character, deps), l),
    ].join(""),
  wire: (panel, app, character, deps) => {
    wireCards(panel, app, character, deps);
    const plan = panel.querySelector(`.${MODULE_ID}-plan`);
    if (plan) wirePlan(plan, app, character, deps);
  },
};
