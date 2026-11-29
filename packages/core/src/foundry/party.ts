import type { FoundryPort } from "./port.ts";
import type { Choosable } from "./research-ask.ts";

const OWNER = 3;

/** Characters a player owns: the party who might drink or train. */
export function partyOf(port: FoundryPort): readonly Choosable[] {
  return port
    .characters()
    .filter((c) =>
      Object.entries(c.ownership).some(
        ([user, level]) =>
          user !== "default" && level >= OWNER && port.isPlayer(user),
      ),
    )
    .map((c) => ({ uuid: c.uuid, name: c.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
