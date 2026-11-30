import { MODULE_ID } from "../constants.ts";
import { readAdoptedStaff } from "../domain/adopted-staff.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { deletion, replacement } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Lets go of one of the module's staff actors (docs/PLAN.md 8.4, 8.10):
 * one the module hired is deleted; one the adoption wizard linked is
 * kept, with the ownership it had before and none of the module's
 * flags. Only the bastion's record, which GMs alone write, gives the
 * ownership back; the actor's own `adopted` mark, which its owner could
 * set, only ever keeps an actor from being deleted.
 * On a GM's client.
 */
export async function letGo(
  actor: ActorDocument,
  character: ActorDocument,
  port: FoundryPort,
): Promise<void> {
  const bastion = findBastionActor(character, port);
  const record = bastion ? flag(bastion, FLAG.adoptedStaff) : undefined;
  const before = readAdoptedStaff(record).get(actor.id);
  if (!bastion || !before) {
    // Linked, but its record is gone: kept, as it is, without our flags.
    if (flag(actor, FLAG.adopted) === true)
      await actor.update({ [`flags.${MODULE_ID}`]: deletion() });
    else await actor.delete?.();
    return;
  }
  await actor.update({
    ownership: replacement({ ...before }),
    [`flags.${MODULE_ID}`]: deletion(),
  });
  await bastion.update({
    [`flags.${MODULE_ID}.${FLAG.adoptedStaff}.${actor.id}`]: deletion(),
  });
}
