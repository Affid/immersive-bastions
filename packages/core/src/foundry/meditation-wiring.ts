import { MODULE_ID } from "../constants.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { FLAG } from "./flags.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { FoundryPort } from "./port.ts";
import type { Serializer } from "./serial.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Fortify Self's days are counted before each advance (docs/PLAN.md 8.6,
 * M6 part 2), on the active GM's client, in the character's queue, as
 * visits are; the work is in the GM's chunk, loaded only for a bastion
 * with a meditation under way.
 */
export interface MeditationEnv {
  readonly port: FoundryPort;
  readonly services: LoadServices;
  readonly gmState: GmStateStore;
  readonly recipients: (character: ActorDocument) => readonly string[];
}

type OnDays = (actor: ActorDocument, days: number) => Promise<void>;

export function meditationBeforeAdvance(
  env: MeditationEnv,
  serial: Serializer,
): OnDays {
  return (actor, days) =>
    serial(actor.uuid, async () => {
      const bastion = findBastionActor(actor, env.port);
      if (bastion?.getFlag(MODULE_ID, FLAG.meditation) === undefined) return;
      await (
        await env.services()
      ).passMeditation(actor, bastion, days, {
        port: env.port,
        recipients: env.recipients,
        gm: env.gmState,
      });
    });
}

/**
 * The study of a Museum's treasure, counted as Fortify Self is
 * (docs/PLAN-KHORVAIRE-ROOMS.md 4.8): the GM's chunk loaded only for a
 * bastion with a study.
 */
export function studyBeforeAdvance(
  env: MeditationEnv,
  serial: Serializer,
): OnDays {
  return (actor, days) =>
    serial(actor.uuid, async () => {
      const bastion = findBastionActor(actor, env.port);
      if (bastion?.getFlag(MODULE_ID, FLAG.study) === undefined) return;
      await (
        await env.services()
      ).passStudy(actor, bastion, days, {
        port: env.port,
        recipients: env.recipients,
        gm: env.gmState,
      });
    });
}

/** Several hooks before an advance, one after another. */
export function inTurn(...hooks: readonly OnDays[]): OnDays {
  return async (actor, days) => {
    for (const hook of hooks) await hook(actor, days);
  };
}
