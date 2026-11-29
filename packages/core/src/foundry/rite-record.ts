import { DEMIPLANE, SANCTUM } from "../domain/rest-rooms.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";

/**
 * The Sanctum's Fortifying Rites and the Demiplane's Arcane Resilience
 * start when their Empower order is issued (docs/PLAN.md 8.6, M6 part 3):
 * once the GM's client has recorded one, the GM's chunk puts the rite on
 * its character.
 */
export function riteRecorder(deps: {
  readonly services: LoadServices;
  readonly port: FoundryPort;
  readonly recipients: (character: ActorDocument) => readonly string[];
}): (facility: FacilityItem, order: string) => Promise<void> {
  return async (facility, order) => {
    const subtype = facility.system.type.subtype;
    if (order !== "empower" || (subtype !== SANCTUM && subtype !== DEMIPLANE))
      return;
    await (
      await deps.services()
    ).grantRite(facility, { port: deps.port, recipients: deps.recipients });
  };
}
