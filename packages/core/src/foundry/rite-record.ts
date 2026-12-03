import { DEMIPLANE, SANCTUM } from "../domain/rest-rooms.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * The Sanctum's Fortifying Rites and the Demiplane's Arcane Resilience
 * start when their Empower order is issued (docs/PLAN.md 8.6, M6 part 3):
 * once the GM's client has recorded one, the GM's chunk puts the rite on
 * its character. A failure is reported, never thrown into the recording.
 */
export function riteRecorder(deps: {
  readonly services: LoadServices;
  readonly port: FoundryPort;
  readonly recipients: (character: ActorDocument) => readonly string[];
  readonly onError: (error: unknown) => void;
}): (facility: FacilityItem, order: string) => Promise<void> {
  return async (facility, order) => {
    const subtype = roomKind(facility);
    if (order !== "empower" || (subtype !== SANCTUM && subtype !== DEMIPLANE))
      return;
    try {
      await (
        await deps.services()
      ).grantRite(facility, { port: deps.port, recipients: deps.recipients });
    } catch (error: unknown) {
      // The order is recorded and paid either way; the rite is reported.
      deps.onError(error);
    }
  };
}
