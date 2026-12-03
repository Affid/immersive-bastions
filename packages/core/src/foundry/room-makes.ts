import { MODULE_ID } from "../constants.ts";
import { readGardenTypes, readWorkshopTools } from "../domain/modes.ts";
import {
  harvestYields,
  roomRecipes,
  roomTools,
} from "../domain/room-crafts.ts";
import { escapeHtml } from "./html.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * What a craft or harvest room makes, in names, for its card on the Rooms
 * tab (M6 part 4): the tools it crafts with, its own items, its harvests
 * in the rules' numbers.
 */
export interface RoomMakes {
  readonly tools: readonly string[];
  readonly own: readonly string[];
  readonly harvests: readonly string[];
}

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.bastion.rooms.makes`;

function nameOf(uuid: string, port: FoundryPort): string | undefined {
  const name = (port.fromUuidSync(uuid) as { name?: unknown } | null)?.name;
  return typeof name === "string" ? name : undefined;
}

export function roomMakes(
  facility: FacilityItem,
  port: FoundryPort,
): RoomMakes | undefined {
  const subtype = roomKind(facility);
  const size = facility.system.size ?? "";
  const tools = roomTools({
    subtype,
    workshopTools: readWorkshopTools(flag(facility, FLAG.workshopTools), size),
    remembered: false,
  }).map((tool) => port.localize(`${MODULE_ID}.crafts.tools.${tool}`));
  const own = roomRecipes(subtype)
    .flatMap((recipe) => recipe.shows)
    .flatMap((uuid) => nameOf(uuid, port) ?? []);
  const harvests = harvestYields({
    subtype,
    gardenTypes: readGardenTypes(flag(facility, FLAG.gardenTypes), size),
  }).map((y) => `${String(y.quantity)} ${nameOf(y.uuid, port) ?? y.id}`);
  const empty = tools.length + own.length + harvests.length === 0;
  return empty ? undefined : { tools, own, harvests };
}

export function makesHtml(makes: RoomMakes | undefined, l: Localize): string {
  if (!makes) return "";
  const line = (key: string, names: readonly string[]): string =>
    names.length === 0
      ? ""
      : `<p class="ib-muted">${escapeHtml(l(`${T}.${key}`, { names: names.join(", ") }))}</p>`;
  return [
    line("tools", makes.tools),
    line("own", makes.own),
    line("harvests", makes.harvests),
  ].join("");
}
