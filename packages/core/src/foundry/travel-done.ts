import { MODULE_ID } from "../constants.ts";
import { settlingOrder } from "../domain/khorvaire-rooms.ts";
import type { ResearchNote } from "../domain/research.ts";
import { roomKind } from "../domain/room-kind.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { tell } from "./benefit-common.ts";
import { cardData, type CircleDeps } from "./circle.ts";
import { flag, FLAG } from "./flags.ts";
import { plainName } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import { orderRecordOf } from "./room-store.ts";
import { isFacility, type FacilityItem } from "./types.ts";

/**
 * Bastions that travel (docs/PLAN-KHORVAIRE-ROOMS.md 5), on the active
 * GM's client, in the GM's chunk. When a helm's Travel ends, the
 * bastion's Inquisitive Agency and Manifest Zone are marked to settle;
 * the next order the GM's client recorded as settling clears the mark
 * and gives nothing else. Moving maps, distances and the journey stay
 * the GM's.
 */
const T = `${MODULE_ID}.travel.card`;

/** The card's lines: where the journey ended, and which rooms settle. */
function travelLines(
  helm: FacilityItem,
  note: ResearchNote | null | undefined,
  settle: readonly FacilityItem[],
  port: FoundryPort,
): readonly string[] {
  const say = (key: string, data: Readonly<Record<string, string>> = {}) =>
    port.localize(`${T}.${key}`, { room: plainName(helm.name), ...data });
  const rooms = settle.map((room) => plainName(room.name)).join(", ");
  return [
    note?.kind === "travel"
      ? say("arrived", { destination: note.destination })
      : say("ended"),
    ...(rooms ? [say("unsettled", { rooms })] : []),
  ];
}

/** A helm's Travel ended: the rooms marked to settle, and a card. */
export async function travelDone(
  facility: FacilityItem,
  deps: CircleDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const bastion = findBastionActor(character, deps.port);
  const note = bastion ? orderRecordOf(bastion, facility.id)?.note : null;
  const settle = character.items.filter(
    (item) => isFacility(item) && settlingOrder(roomKind(item)) !== undefined,
  ) as FacilityItem[];
  for (const room of settle)
    await room.setFlag(MODULE_ID, FLAG.unsettled, true);
  const lines = travelLines(facility, note, settle, deps.port);
  await deps.port.createChatMessage(
    cardData(character, facility.name, lines, deps, "benefit"),
  );
}

/**
 * The end of an order the GM's client recorded as settling: the mark
 * goes, a card says so (`key`, under the travel cards), and true tells
 * the caller to give nothing else.
 */
export async function settledNow(
  facility: FacilityItem,
  key: "network" | "linked" | "unlinked",
  deps: CircleDeps,
  data: Readonly<Record<string, string>> = {},
): Promise<boolean> {
  const character = facility.parent;
  const bastion = character
    ? findBastionActor(character, deps.port)
    : undefined;
  const path = `${FLAG.orderRecords}.${facility.id}.settling`;
  if (!character || !bastion || flag(bastion, path) !== true) return false;
  await facility.unsetFlag(MODULE_ID, FLAG.unsettled);
  const line = deps.port.localize(`${T}.${key}`, {
    room: plainName(facility.name),
    ...data,
  });
  await tell(character, facility, line, deps);
  return true;
}
