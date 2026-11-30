import { MODULE_ID } from "../constants.ts";
import { ownershipBack, readAdoptedStaff } from "../domain/adopted-staff.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Lets go of one of the module's staff actors (docs/PLAN.md 8.4, 8.10):
 * one the module hired is deleted; one the adoption wizard linked is
 * kept, with the ownership it had before and none of the module's
 * flags. Only the bastion's record, which GMs alone write, says which.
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
    await actor.delete?.();
    return;
  }
  const back = ownershipBack(actor.ownership, before);
  await actor.update({
    ownership: {
      ...back.set,
      ...Object.fromEntries(back.remove.map((user) => [user, deletion()])),
    },
    [`flags.${MODULE_ID}`]: deletion(),
  });
  await bastion.update({
    [`flags.${MODULE_ID}.${FLAG.adoptedStaff}.${actor.id}`]: deletion(),
  });
}
