import { MODULE_ID } from "../constants.ts";
import { FLAG } from "./flags.ts";
import type { StaffRole } from "./roster.ts";
import type { ActorDocument } from "./types.ts";

/** A new staff actor's data: named, owned and filed like the character. */
export function staffData(
  character: ActorDocument,
  name: string,
  role: StaffRole,
): object {
  return {
    name,
    type: "npc",
    ownership: { ...character.ownership },
    ...(character.folder ? { folder: character.folder.id } : {}),
    flags: { [MODULE_ID]: { [FLAG.owner]: character.uuid, [FLAG.role]: role } },
  };
}
