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

/**
 * Whom an owner may name for their bastion (the Sanctum's rites, the
 * Observatory's charm, the Theater's contributors): the party and the
 * owner; a GM any character.
 */
export function choosableFor(
  character: { readonly uuid: string; readonly name: string },
  port: FoundryPort,
  gm: boolean,
): readonly Choosable[] {
  const pool = gm
    ? port
        .characters()
        .map((c) => ({ uuid: c.uuid, name: c.name }))
        .sort((a, b) => a.name.localeCompare(b.name))
    : partyOf(port);
  return pool.some((c) => c.uuid === character.uuid)
    ? pool
    : [...pool, { uuid: character.uuid, name: character.name }];
}
