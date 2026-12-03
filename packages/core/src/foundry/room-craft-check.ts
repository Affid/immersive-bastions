import { MODULE_ID } from "../constants.ts";
import { craftKey, isRemembered } from "../domain/craft-allowed.ts";
import { readGardenTypes, readWorkshopTools } from "../domain/modes.ts";
import {
  checkHarvest,
  checkRoomCraft,
  harvestYields,
  listsCrafts,
  GARDEN,
  GREENHOUSE,
  type Recipe,
} from "../domain/room-crafts.ts";
import type { RoomOrder } from "../domain/room-order.ts";
import type { ToolKey } from "../domain/tool-crafts.ts";
import { craftItemOf, isMagicDoc, itemSource } from "./candidate.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ModuleSettings } from "./settings.ts";
import type { FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * What a room makes of its ordinary craft or harvest item (M6 part 4),
 * read from the facility as dnd5e saved it and the room's modes. The
 * player's veto, the GM's recording and the check before an advance all
 * ask here, so a forged item never runs. Magic items are left to the
 * category rules (caps.ts).
 */
export type RoomVerdict =
  | {
      readonly kind: "ok";
      readonly recipe?: Recipe;
      /** A harvest's number by the rules. */
      readonly quantity?: number;
    }
  | { readonly kind: "refused"; readonly reason: Refusal }
  /** No list knows the item: it waits for a GM. */
  | { readonly kind: "unlisted" };

export type Refusal =
  | { readonly code: "no-tools" | "no-type" | "not-harvest" | "unreadable" }
  | {
      readonly code: "elsewhere";
      readonly tools: readonly ToolKey[];
      readonly rooms: readonly string[];
    };

const OK: RoomVerdict = Object.freeze({ kind: "ok" });

const refusal = (reason: Refusal): RoomVerdict => ({
  kind: "refused",
  reason,
});

const harvests = (subtype: string): boolean =>
  subtype === GARDEN || subtype === GREENHOUSE;

function harvestVerdict(facility: FacilityItem, doc: unknown): RoomVerdict {
  const subtype = roomKind(facility);
  if (!harvests(subtype)) return OK;
  const item = craftItemOf(doc);
  if (!item) return refusal({ code: "unreadable" });
  const verdict = checkHarvest(item.identifier, {
    subtype,
    gardenTypes: gardenTypesOf(facility),
  });
  if (verdict.kind === "ok")
    return verdict.quantity === undefined
      ? OK
      : { kind: "ok", quantity: verdict.quantity };
  return refusal({ code: verdict.kind });
}

/** The key a GM's Accept remembers the item by. */
export function rememberKey(doc: unknown): string | undefined {
  const item = craftItemOf(doc);
  if (!item) return undefined;
  const uuid = (doc as { uuid?: unknown }).uuid;
  return craftKey(
    item.identifier,
    itemSource(doc) ?? (typeof uuid === "string" ? uuid : undefined),
  );
}

function craftVerdict(
  facility: FacilityItem,
  doc: unknown,
  settings: ModuleSettings,
): RoomVerdict {
  const subtype = roomKind(facility);
  if (!listsCrafts(subtype) || isMagicDoc(doc)) return OK;
  const item = craftItemOf(doc);
  if (!item) return refusal({ code: "unreadable" });
  const key = rememberKey(doc);
  const verdict = checkRoomCraft(item, {
    subtype,
    workshopTools: readWorkshopTools(
      flag(facility, FLAG.workshopTools),
      facility.system.size ?? "",
    ),
    remembered:
      key !== undefined && isRemembered(settings.craftAllowed, key, subtype),
  });
  if (verdict.kind === "ok") return verdict;
  if (verdict.kind === "unlisted") return verdict;
  if (verdict.kind === "no-tools") return refusal({ code: "no-tools" });
  return refusal({
    code: "elsewhere",
    tools: verdict.tools,
    rooms: verdict.rooms,
  });
}

export function gardenTypesOf(facility: FacilityItem) {
  return readGardenTypes(
    flag(facility, FLAG.gardenTypes),
    facility.system.size ?? "",
  );
}

/** The room's verdict on the item of a craft or harvest order. */
export function roomVerdict(
  facility: FacilityItem,
  order: string,
  doc: unknown,
  settings: ModuleSettings,
): RoomVerdict {
  if (!settings.enforceCaps) return OK;
  if (order === "harvest") return harvestVerdict(facility, doc);
  if (order === "craft") return craftVerdict(facility, doc, settings);
  return OK;
}

/** The verdict on what the room runs now, its item read synchronously. */
export function runningVerdict(
  facility: FacilityItem,
  room: RoomOrder,
  settings: ModuleSettings,
  port: FoundryPort,
): RoomVerdict {
  if (!room.craftItem) return OK;
  const doc = port.fromUuidSync(room.craftItem);
  return roomVerdict(facility, room.order, doc, settings);
}

/** A recipe's price and a harvest's number, for the GM's pricing. */
export function craftChoices(verdict: RoomVerdict): {
  readonly recipe?: Recipe;
  readonly harvestQuantity?: number;
} {
  if (verdict.kind !== "ok") return {};
  return {
    ...(verdict.recipe ? { recipe: verdict.recipe } : {}),
    ...(verdict.quantity === undefined
      ? {}
      : { harvestQuantity: verdict.quantity }),
  };
}

const T = `${MODULE_ID}.crafts`;

function makers(
  reason: Extract<Refusal, { code: "elsewhere" }>,
  port: FoundryPort,
): string {
  return [
    ...reason.tools.map((tool) => port.localize(`${T}.tools.${tool}`)),
    ...reason.rooms.map((room) => port.localize(`${T}.rooms.${room}`)),
  ].join(", ");
}

function yieldNames(facility: FacilityItem, port: FoundryPort): string {
  const room = {
    subtype: roomKind(facility),
    gardenTypes: gardenTypesOf(facility),
  };
  return harvestYields(room)
    .map((y) => {
      const name = (port.fromUuidSync(y.uuid) as { name?: unknown } | null)
        ?.name;
      return `${y.quantity} ${typeof name === "string" ? name : y.id}`;
    })
    .join(", ");
}

/** What the player reads when the room refuses the item. */
export function refusalNotice(
  reason: Refusal,
  facility: FacilityItem,
  port: FoundryPort,
): string {
  const data = { facility: facility.name };
  switch (reason.code) {
    case "unreadable":
      return port.localize(`${MODULE_ID}.caps.unreadable`);
    case "elsewhere":
      return port.localize(`${T}.elsewhere`, {
        ...data,
        makers: makers(reason, port),
      });
    case "not-harvest":
      return port.localize(`${T}.notHarvest`, {
        ...data,
        yields: yieldNames(facility, port),
      });
    case "no-tools":
      return port.localize(`${T}.noTools`, data);
    case "no-type":
      return port.localize(`${T}.noType`, data);
  }
}
