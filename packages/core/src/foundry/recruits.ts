import { MENAGERIE } from "../domain/menagerie.ts";
import { recruitCreature } from "./creatures.ts";
import type { FoundryPort } from "./port.ts";
import { recruitDefenders } from "./staff.ts";
import type { FacilityItem } from "./types.ts";

export interface RecruitDeps {
  readonly port: FoundryPort;
  /** The auto-staffing setting, which covers the Barrack's free defenders. */
  readonly autoStaff: () => boolean;
}

/**
 * A finished recruit order (docs/PLAN.md, 8.4), on the active GM's client:
 * a Barrack's defenders, a Menagerie's creature. dnd5e itself does
 * nothing for any recruit.
 */
export async function recruitDone(
  facility: FacilityItem,
  deps: RecruitDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const subtype = facility.system.type.subtype;
  if (subtype === "barrack" && deps.autoStaff())
    await recruitDefenders(character, facility, deps.port);
  else if (subtype === MENAGERIE)
    await recruitCreature(character, facility, deps.port);
}
