import { MODULE_ID } from "../constants.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { applyRolledEvent } from "./bastion-events.ts";
import { deletion } from "./deletion.ts";
import { readEventChoices } from "./event-choices-read.ts";
import type { CloseDeps } from "./event-close.ts";
import { redrawEvent } from "./event-draw.ts";
import { choiceKey } from "./event-offers.ts";
import { readLedger } from "./flags.ts";
import type { ActorDocument } from "./types.ts";

/**
 * After an entry is paid or waived (docs/PLAN.md 8.7): the choice it
 * belonged to ends. A bribe keeps the hireling; an Extraordinary
 * Opportunity rolls another event, rerolling itself.
 */
export async function eventSettled(
  character: ActorDocument,
  entryId: string,
  deps: CloseDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  const choice = Object.values(readEventChoices(bastion)).find(
    (c) => c.ledgerId === entryId,
  );
  const status = readLedger(bastion)[entryId]?.status;
  if (!choice || (status !== "paid" && status !== "waived")) return;
  await bastion.update({ [choiceKey(choice.id)]: deletion() });
  if (choice.kind !== "opportunity") return;
  try {
    const kind = await redrawEvent(deps);
    await applyRolledEvent(kind, character, bastion, deps);
  } catch (error: unknown) {
    // Paid, and its choice gone: the GM rolls by hand (api.rollEvent).
    deps.port.notify(
      "error",
      deps.port.localize(`${MODULE_ID}.events.opportunity.rerollFailed`),
    );
    throw error;
  }
}
