import type { HoldReason } from "../domain/order-hold.ts";
import { holdCardData } from "./hold-card.ts";
import type { FoundryPort } from "./port.ts";
import { setHold } from "./room-store.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";

/**
 * Holds a room (no progress until a GM decides) and whispers the GMs a
 * card with Accept and Reset; used by the check before an advance and,
 * for an item no tool list knows, by the recording (M6 part 4).
 */
export async function holdRoom(
  facility: FacilityItem,
  bastion: ActorDocument,
  reason: HoldReason,
  costGp: number,
  deps: {
    readonly port: FoundryPort;
    readonly gmIds: () => readonly string[];
    /** No card: a first meeting tells the GMs once (docs/PLAN.md 8.10). */
    readonly quiet?: boolean;
  },
  craftItem?: string | null,
): Promise<void> {
  const hold = {
    reason,
    costGp,
    at: deps.port.worldTime(),
    ...(craftItem ? { craftItem } : {}),
  };
  await setHold(bastion, facility.id, hold);
  if (deps.quiet) return;
  await deps.port.createChatMessage(
    holdCardData(facility, hold, deps.port, deps.gmIds()),
  );
}
