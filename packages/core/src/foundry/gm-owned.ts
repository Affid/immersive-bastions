import { findBastionActor } from "./bastion-actor.ts";
import type { Caller } from "./gm-handlers.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument } from "./types.ts";

/** What the GM's client needs to know who may act for a character. */
export interface OwnedDeps {
  readonly port: FoundryPort;
  readonly userOwns: (userId: string, actor: ActorDocument) => boolean;
}

export interface Owned {
  readonly character: ActorDocument;
  readonly bastion: ActorDocument;
}

const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;

/** The character the caller may act for (an owner or a GM), and its bastion. */
export function ownedBy(
  characterUuid: unknown,
  caller: Caller,
  deps: OwnedDeps,
): Owned | GmAnswer {
  if (typeof characterUuid !== "string" || !ACTOR_UUID.test(characterUuid))
    return refused("malformed");
  const character = deps.port.fromUuidSync(characterUuid) as
    ActorDocument | undefined;
  if (character?.type !== "character") return refused("missing");
  if (!caller.isGM && !deps.userOwns(caller.id, character))
    return refused("forbidden");
  const bastion = findBastionActor(character, deps.port);
  return bastion ? { character, bastion } : refused("no-bastion");
}
