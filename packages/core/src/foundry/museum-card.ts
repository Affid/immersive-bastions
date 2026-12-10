import { MODULE_ID } from "../constants.ts";
import {
  isMuseumCharm,
  type MuseumOrigin,
} from "../domain/khorvaire-charms.ts";
import { MUSEUM } from "../domain/khorvaire-rooms.ts";
import {
  isMuseumOrigin,
  readOrigins,
  readStudy,
  type Study,
} from "../domain/museum.ts";
import {
  isExpired,
  isSpent,
  readRestItemFlag,
} from "../domain/rest-item-flag.ts";
import { roomKind } from "../domain/room-kind.ts";
import { BENEFIT_ACTION } from "./benefit-wiring.ts";
import { tellOutcome } from "./chat.ts";
import { flag, FLAG } from "./flags.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { FoundryPort } from "./port.ts";
import type { ModeDeps } from "./room-modes.ts";
import { presenceOf } from "./turn-engine.ts";
import {
  isFacility,
  itemsOf,
  type ActorDocument,
  type FacilityItem,
} from "./types.ts";

/**
 * Study and Stop on a Museum's card (docs/PLAN-KHORVAIRE-ROOMS.md 4.8),
 * in the window's chunk, as Meditate is on a Meditation Chamber's: a
 * Study button per treasure for an owner at the bastion (or a GM) while
 * no study runs and the owner holds no Museum charm; Stop for an owner
 * or a GM while one runs here. The active GM's client checks again.
 */
export interface StudyCard {
  /** The treasure under study here, and its days so far. */
  readonly origin?: MuseumOrigin;
  readonly days?: number;
  /** The treasures this user may start studying now. */
  readonly canStudy: readonly MuseumOrigin[];
  readonly canStop: boolean;
  /** The owner holds a Museum charm, so no study can start. */
  readonly held: boolean;
}

type CardDeps = Pick<ModeDeps, "port" | "isGM" | "canManage" | "gm">;

/** Neither expired nor spent, as the GM's copy (museum-study.ts) has it. */
function holdsMuseumCharm(character: ActorDocument, now: number): boolean {
  return itemsOf(character).some((item) => {
    const charm = readRestItemFlag(item.getFlag(MODULE_ID, FLAG.restItem));
    const system = item.system as { uses?: { max?: unknown } } | null;
    return (
      charm?.kind === "charm" &&
      isMuseumCharm(charm.key) &&
      !isExpired(charm, now) &&
      !isSpent(system?.uses)
    );
  });
}

/** The owner's study, unless its Museum is gone: then there is none. */
export function liveStudy(
  character: ActorDocument,
  bastion: ActorDocument | undefined,
): Study | undefined {
  const study = bastion ? readStudy(flag(bastion, FLAG.study)) : undefined;
  const room = study ? character.items.get(study.facilityId) : undefined;
  return isFacility(room) && roomKind(room) === MUSEUM ? study : undefined;
}

function atHome(bastion: ActorDocument | undefined, deps: CardDeps): boolean {
  if (!bastion) return false;
  const presence = presenceOf(bastion, deps);
  return !presence.away && !presence.outOfCommission;
}

export function studyCard(
  facility: FacilityItem,
  character: ActorDocument,
  bastion: ActorDocument | undefined,
  deps: CardDeps,
): StudyCard | undefined {
  if (roomKind(facility) !== MUSEUM) return undefined;
  const gm = deps.isGM();
  const manages = gm || deps.canManage(character);
  const running = liveStudy(character, bastion);
  const here = running?.facilityId === facility.id ? running : undefined;
  const held = holdsMuseumCharm(character, deps.port.worldTime());
  const open = !running && !held && (gm || (manages && atHome(bastion, deps)));
  const size = facility.system.size ?? "";
  return {
    ...(here ? { origin: here.origin, days: here.days } : {}),
    canStudy: open ? readOrigins(flag(facility, FLAG.origins), size) : [],
    canStop: here !== undefined && manages,
    held,
  };
}

/** The card's field: a Museum's study, nothing for other rooms. */
export function studyField(
  facility: FacilityItem,
  character: ActorDocument,
  bastion: ActorDocument | undefined,
  deps: CardDeps,
): { readonly study?: StudyCard } {
  const study = studyCard(facility, character, bastion, deps);
  return study ? { study } : {};
}

/** Study of a treasure, or Stop without one, through the GM's client. */
export async function askStudy(
  character: ActorDocument,
  roomId: string,
  origin: string | undefined,
  deps: {
    readonly port: FoundryPort;
    readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  },
): Promise<void> {
  if (origin !== undefined && !isMuseumOrigin(origin)) return;
  const answer = await deps.askGm(BENEFIT_ACTION, {
    characterUuid: character.uuid,
    action: origin === undefined ? "endStudy" : "study",
    facilityId: roomId,
    ...(origin === undefined ? {} : { origin }),
  });
  tellOutcome(answer, `${MODULE_ID}.museum.outcome`, deps.port);
}
