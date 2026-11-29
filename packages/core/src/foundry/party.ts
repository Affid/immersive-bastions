import type { FoundryPort } from "./port.ts";
import type { Choosable } from "./research-ask.ts";

const OWNER = 3;

/** A character some player owns: one of the party. */
export function isPlayerCharacter(
  actor: {
    readonly type?: string;
    readonly ownership?: Readonly<Record<string, number>>;
  },
  port: Pick<FoundryPort, "isPlayer">,
): boolean {
  return (
    actor.type === "character" &&
    Object.entries(actor.ownership ?? {}).some(
      ([user, level]) =>
        user !== "default" && level >= OWNER && port.isPlayer(user),
    )
  );
}

/** Characters a player owns: the party who might drink or train. */
export function partyOf(port: FoundryPort): readonly Choosable[] {
  return port
    .characters()
    .filter((c) => isPlayerCharacter(c, port))
    .map((c) => ({ uuid: c.uuid, name: c.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
