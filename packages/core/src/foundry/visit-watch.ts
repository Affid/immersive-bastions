import { findBastionActor } from "./bastion-actor.ts";
import { readBastionVisits } from "./flags.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { FoundryPort } from "./port.ts";
import type { Serializer } from "./serial.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The Teleportation Circle's visits (docs/PLAN.md 8.6) as the entry sees
 * them: whether a bastion has any. The GM's services chunk does the rest,
 * so a bastion without visits loads nothing.
 */

export interface VisitWatchDeps {
  readonly port: FoundryPort;
  readonly services: LoadServices;
  /** The character's owners and the GMs, for whispers. */
  readonly recipients: (character: ActorDocument) => readonly string[];
  readonly isGM: () => boolean;
  readonly onError: (error: unknown) => void;
}

const hasVisits = (bastion: ActorDocument): boolean =>
  Object.keys(readBastionVisits(bastion)).length > 0;

/**
 * At the start of an advance, in the character's queue: the visits lose
 * its days, so a visit that begins during the advance keeps them.
 */
export function visitsBeforeAdvance(
  deps: VisitWatchDeps,
  serial: Serializer,
): (actor: ActorDocument, days: number) => Promise<void> {
  return (actor, days) =>
    serial(actor.uuid, async () => {
      const bastion = findBastionActor(actor, deps.port);
      if (!bastion || !hasVisits(bastion)) return;
      await (await deps.services()).passVisits(actor, bastion, days, deps);
    });
}

/**
 * An attack ends every visit. It never takes the character's queue: an
 * attack can come inside a request, which holds it already. A failure is
 * reported and doesn't stop the attack.
 */
export function visitsAttacked(
  deps: VisitWatchDeps,
): (character: ActorDocument, bastion: ActorDocument) => Promise<void> {
  return async (character, bastion) => {
    if (!deps.isGM() || !hasVisits(bastion)) return;
    await deps
      .services()
      .then((services) => services.endVisits(character, bastion, deps))
      .catch(deps.onError);
  };
}
