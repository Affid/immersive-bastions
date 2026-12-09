import { MODULE_ID } from "../constants.ts";
import { roomBenefit, type BenefitRoom } from "../domain/benefits.ts";
import { AMETHYST_DEN, ZHENTARIM_STATION } from "../domain/faerun-rooms.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { tell } from "./benefit-common.ts";
import { applyBenefit, type EffectTarget } from "./benefit-effects.ts";
import { plainName } from "./circle.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { OutcomeDeps } from "./research-done.ts";
import type { SettingsStore } from "./settings.ts";
import { presenceOf } from "./turn-engine.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";

/**
 * The Heroes of Faerûn rooms' finished orders (docs/PLAN.md 8.13), on
 * the active GM's client, in the GM's chunk, in the
 * character's queue: the Amethyst Dragon Den's Empower gives the owner
 * psychic resistance for 7 days if the owner is at the bastion then;
 * the Zhentarim Travel Station's Research gives the owner Reconnaissance,
 * which has no fixed end. Each ends with a card to the owners and GMs.
 */
export interface BookOutcomeDeps extends OutcomeDeps {
  /** The GM's state, for whether the owner is out of commission. */
  readonly gm: GmStateStore;
  /** The GM's charm items (`manifest-done.ts`); the module's own without. */
  readonly settings?: SettingsStore;
}

export type BookOutcomeKind = "den" | "reconnaissance";

const T = `${MODULE_ID}.faerun.card`;

interface Done {
  readonly character: ActorDocument;
  readonly bastion: ActorDocument;
  readonly facility: FacilityItem;
  readonly deps: BookOutcomeDeps;
}

const say = (done: Done, key: string): string =>
  done.deps.port.localize(`${T}.${key}`, {
    name: plainName(done.character.name),
    room: plainName(done.facility.name),
  });

async function give(done: Done, room: BenefitRoom): Promise<void> {
  await applyBenefit(
    done.character as unknown as EffectTarget,
    roomBenefit(room),
    { facilityUuid: done.facility.uuid, bastionId: done.bastion.id },
    (key, data) => done.deps.port.localize(key, data),
  );
}

/** The Den's 8 hours a day are at the bastion: away, nothing comes. */
async function denDone(done: Done): Promise<void> {
  const presence = presenceOf(done.bastion, done.deps);
  if (presence.away || presence.outOfCommission) {
    await tell(
      done.character,
      done.facility,
      say(done, "denMissed"),
      done.deps,
    );
    return;
  }
  await give(done, AMETHYST_DEN);
  await tell(done.character, done.facility, say(done, "denDone"), done.deps);
}

/** Reconnaissance lasts until the journey ends: the owner deletes it. */
async function reconDone(done: Done): Promise<void> {
  await give(done, ZHENTARIM_STATION);
  await tell(done.character, done.facility, say(done, "recon"), done.deps);
}

export async function bookOutcomeDone(
  facility: FacilityItem,
  kind: BookOutcomeKind,
  deps: BookOutcomeDeps,
): Promise<void> {
  const character = facility.parent;
  const bastion = character && findBastionActor(character, deps.port);
  if (!character || !bastion) return;
  const done: Done = { character, bastion, facility, deps };
  if (kind === "den") await denDone(done);
  else await reconDone(done);
}
