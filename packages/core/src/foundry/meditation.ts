import { MODULE_ID } from "../constants.ts";
import { fortifyBenefit } from "../domain/benefits.ts";
import { meditate, pickSaves, readMeditation } from "../domain/fortify.ts";
import { absent, roomOf, tell, type BenefitDeps } from "./benefit-common.ts";
import { applyBenefit, type EffectTarget } from "./benefit-effects.ts";
import { plainName } from "./circle.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import { MEDITATION_CHAMBER } from "./mode-read.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";

/**
 * Fortify Self (docs/PLAN.md 8.6, M6 part 2), on the active GM's client,
 * in the GM's chunk: the owner starts or stops the meditation (requests),
 * and before each advance the days are counted; an owner away voids it;
 * at seven, two different saves are rolled and get advantage for 7 days.
 */
const T = `${MODULE_ID}.benefits`;
const KEY = `flags.${MODULE_ID}.${FLAG.meditation}`;
/** Rolls of the d6 at most, to find two different saves. */
const MAX_ROLLS = 20;

const l =
  (deps: BenefitDeps) =>
  (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(key, data);

export async function startMeditation(
  owned: Owned,
  facilityId: string,
  caller: Caller,
  deps: BenefitDeps,
): Promise<GmAnswer> {
  const room = roomOf(owned, facilityId, MEDITATION_CHAMBER);
  if (!room) return refused("missing");
  if (readMeditation(flag(owned.bastion, FLAG.meditation)))
    return refused("already");
  if (absent(owned, caller, deps)) return refused("away");
  await owned.bastion.update({
    [KEY]: { facilityId, days: 0, startedAt: deps.port.worldTime() },
  });
  await tell(
    owned.character,
    room,
    l(deps)(`${T}.card.meditating`, {
      name: plainName(owned.character.name),
      room: plainName(room.name),
    }),
    deps,
  );
  return { ok: true, value: "meditating" };
}

export async function stopMeditation(
  owned: Owned,
  facilityId: string,
  deps: BenefitDeps,
): Promise<GmAnswer> {
  const meditation = readMeditation(flag(owned.bastion, FLAG.meditation));
  const room = roomOf(owned, facilityId, MEDITATION_CHAMBER);
  if (meditation?.facilityId !== facilityId || !room) return refused("missing");
  await owned.bastion.update({ [KEY]: deletion() });
  await tell(
    owned.character,
    room,
    l(deps)(`${T}.card.stopped`, {
      name: plainName(owned.character.name),
    }),
    deps,
  );
  return { ok: true, value: "stopped" };
}

/** d6 faces until two differ, or the rolls run out. */
async function rollSaves(deps: BenefitDeps): Promise<readonly number[]> {
  const faces: number[] = [];
  for (let i = 0; i < MAX_ROLLS && new Set(faces).size < 2; i += 1)
    faces.push((await deps.port.roll("1d6")).total);
  return faces;
}

async function fortify(
  character: ActorDocument,
  bastion: ActorDocument,
  room: FacilityItem,
  deps: BenefitDeps,
): Promise<void> {
  const saves = pickSaves(await rollSaves(deps));
  const say = l(deps);
  const detail = saves.map((s) => say(`${T}.ability.${s}`)).join(", ");
  await applyBenefit(
    character as unknown as EffectTarget,
    fortifyBenefit(saves),
    { facilityUuid: room.uuid, bastionId: bastion.id },
    say,
    { detail },
  );
  await tell(
    character,
    room,
    say(`${T}.card.fortified`, {
      name: plainName(character.name),
      saves: detail,
    }),
    deps,
  );
}

/** Before an advance of `days`, in the character's queue. */
export async function passMeditation(
  character: ActorDocument,
  bastion: ActorDocument,
  days: number,
  deps: BenefitDeps,
): Promise<void> {
  const meditation = readMeditation(flag(bastion, FLAG.meditation));
  if (!meditation) return;
  const room = roomOf(
    { character, bastion },
    meditation.facilityId,
    MEDITATION_CHAMBER,
  );
  const away = absent({ character, bastion }, { id: "", isGM: false }, deps);
  if (!room || away) {
    await bastion.update({ [KEY]: deletion() });
    if (room)
      await tell(
        character,
        room,
        l(deps)(`${T}.card.voided`, {
          name: plainName(character.name),
        }),
        deps,
      );
    return;
  }
  const step = meditate(meditation, days);
  if (step.kind === "going") {
    if (step.meditation.days !== meditation.days)
      await bastion.update({ [`${KEY}.days`]: step.meditation.days });
    return;
  }
  await bastion.update({ [KEY]: deletion() });
  await fortify(character, bastion, room, deps);
}
