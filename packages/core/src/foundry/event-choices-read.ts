import { MODULE_ID } from "../constants.ts";
import { readChoices, type EventChoices } from "../domain/event-choices.ts";
import { FLAG } from "./flags.ts";

/**
 * A bastion's open event choices (docs/PLAN.md 8.7), read with limits.
 * Apart from the GM's chunk: cards, the Bastion window and the Turn
 * Console read them too.
 */
export function readEventChoices(bastion: {
  getFlag(scope: string, key: string): unknown;
}): EventChoices {
  return readChoices(bastion.getFlag(MODULE_ID, FLAG.eventChoices));
}
