import { MODULE_ID } from "../constants.ts";
import { logError } from "../log.ts";
import {
  isMuseumCharm,
  museumCharm,
  type MuseumOrigin,
} from "../domain/khorvaire-charms.ts";
import { MUSEUM } from "../domain/khorvaire-rooms.ts";
import {
  isStudied,
  readOrigins,
  readStudy,
  studyFor,
  type Study,
} from "../domain/museum.ts";
import type { RestKind } from "../domain/rest-benefits.ts";
import { absent, roomOf, tell, type BenefitDeps } from "./benefit-common.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import { plainName } from "./html.ts";
import { giveCharm, heldCharms, type RestItemDeps } from "./rest-items.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The study of a Museum's treasure (docs/PLAN-KHORVAIRE-ROOMS.md 4.8), on
 * the active GM's client, in the GM's chunk, as Fortify Self is: the
 * owner starts or stops it (requests), refused while they hold a Museum
 * charm; before each advance the days are counted, and an owner away
 * before the 7 days loses it. Once studied, the owner's next long rest
 * at the bastion gives the treasure's charm, on the rest's card.
 */
const T = `${MODULE_ID}.museum`;
const KEY = `flags.${MODULE_ID}.${FLAG.study}`;

type Say = (key: string, data?: Readonly<Record<string, string>>) => string;

const say =
  (deps: { readonly port: { localize: Say } }): Say =>
  (key, data) =>
    deps.port.localize(`${T}.${key}`, data);

/** Neither expired nor spent; the card's copy (museum-card.ts) agrees. */
const holdsMuseumCharm = (
  character: ActorDocument,
  deps: Pick<RestItemDeps, "port">,
): boolean => heldCharms(character, deps.port.worldTime()).some(isMuseumCharm);

/** The study, unless its Museum is gone: then there is none. */
function studyOf(owned: Owned): Study | undefined {
  const study = readStudy(flag(owned.bastion, FLAG.study));
  return study && roomOf(owned, study.facilityId, MUSEUM) ? study : undefined;
}

export async function startStudy(
  owned: Owned,
  facilityId: string,
  origin: MuseumOrigin,
  caller: Caller,
  deps: BenefitDeps,
): Promise<GmAnswer> {
  const room = roomOf(owned, facilityId, MUSEUM);
  const size = room?.system.size ?? "";
  if (!room || !readOrigins(flag(room, FLAG.origins), size).includes(origin))
    return refused("missing");
  if (studyOf(owned)) return refused("already");
  // Not a refusal code: the entry knows those, and this is the Museum's own.
  if (holdsMuseumCharm(owned.character, deps))
    return { ok: true, value: "held" };
  if (absent(owned, caller, deps)) return refused("away");
  await owned.bastion.update({
    [KEY]: { facilityId, origin, days: 0, startedAt: deps.port.worldTime() },
  });
  const l = say(deps);
  await tell(
    owned.character,
    room,
    l("card.studying", {
      name: plainName(owned.character.name),
      origin: l(`origin.${origin}`),
      room: plainName(room.name),
    }),
    deps,
  );
  return { ok: true, value: "studying" };
}

export async function stopStudy(
  owned: Owned,
  facilityId: string,
  deps: BenefitDeps,
): Promise<GmAnswer> {
  const study = readStudy(flag(owned.bastion, FLAG.study));
  const room = roomOf(owned, facilityId, MUSEUM);
  if (study?.facilityId !== facilityId || !room) return refused("missing");
  await owned.bastion.update({ [KEY]: deletion() });
  await tell(
    owned.character,
    room,
    say(deps)("card.stopped", { name: plainName(owned.character.name) }),
    deps,
  );
  return { ok: true, value: "stopped" };
}

/** Before an advance of `days`, in the character's queue. */
export async function passStudy(
  character: ActorDocument,
  bastion: ActorDocument,
  days: number,
  deps: BenefitDeps,
): Promise<void> {
  const study = readStudy(flag(bastion, FLAG.study));
  if (!study) return;
  const owned = { character, bastion };
  const room = roomOf(owned, study.facilityId, MUSEUM);
  // A Museum taken down ends its study, finished or not.
  if (!room) {
    await bastion.update({ [KEY]: deletion() });
    return;
  }
  if (isStudied(study)) return;
  const l = say(deps);
  const name = plainName(character.name);
  if (absent(owned, { id: "", isGM: false }, deps)) {
    await bastion.update({ [KEY]: deletion() });
    await tell(character, room, l("card.voided", { name }), deps);
    return;
  }
  const next = studyFor(study, days);
  if (next.days === study.days) return;
  await bastion.update({ [`${KEY}.days`]: next.days });
  if (isStudied(next))
    await tell(
      character,
      room,
      l("card.studied", { name, origin: l(`origin.${next.origin}`) }),
      deps,
    );
}

/**
 * The charm, the study ended first so a gift that fails midway is never
 * given twice; a gift that fails puts the study back for the next long
 * rest, unless the charm was made after all.
 */
async function giveStudied(
  owned: Owned,
  study: Study,
  deps: RestItemDeps,
): Promise<readonly string[]> {
  await owned.bastion.update({ [KEY]: deletion() });
  const key = museumCharm(study.origin);
  const item = await giveCharm(
    owned.character,
    key,
    study.facilityId,
    deps,
  ).catch((error: unknown) => {
    logError(error);
    return undefined;
  });
  if (item)
    return [
      deps.port.localize(`${MODULE_ID}.rests.card.charm`, { charm: item.name }),
    ];
  if (holdsMuseumCharm(owned.character, deps)) return [];
  await owned.bastion.update({ [KEY]: { ...study } });
  return [say(deps)("restFailed")];
}

/**
 * A rest's lines: after a long rest at the bastion, a studied treasure's
 * charm, from a usable Museum, unless the owner still holds one of its
 * charms; the study ends with it.
 */
export async function museumRest(
  character: ActorDocument,
  bastion: ActorDocument,
  rest: { readonly kind: RestKind; readonly atBastion: boolean },
  deps: RestItemDeps,
): Promise<readonly string[]> {
  if (rest.kind !== "long" || !rest.atBastion) return [];
  const owned = { character, bastion };
  const study = readStudy(flag(bastion, FLAG.study));
  // A study whose Museum is gone is none.
  const room = study ? roomOf(owned, study.facilityId, MUSEUM) : undefined;
  if (!study || !room || !isStudied(study)) return [];
  if (room.system.building?.built === false || room.system.disabled) return [];
  if (holdsMuseumCharm(character, deps)) return [say(deps)("restHeld")];
  return giveStudied(owned, study, deps);
}
