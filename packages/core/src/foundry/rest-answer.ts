import { MODULE_ID } from "../constants.ts";
import type { CharmPicks } from "../domain/charm-items.ts";
import { isFacilityCharm } from "../domain/charms.ts";
import type { RestAction } from "../domain/rest-answer.ts";
import {
  forgeCharged,
  ownerGrant,
  readRestMarks,
  readRite,
  restAtBastion,
  restTempHp,
  tempAfter,
  type OwnerGrant,
  type RestKind,
  type RestRoom,
  type Rite,
} from "../domain/rest-benefits.ts";
import { spentLevels, type SlotState } from "../domain/spell-slots.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { cardData, type CircleDeps } from "./circle.ts";
import { flag, FLAG } from "./flags.ts";
import type { Caller } from "./gm-handlers.ts";
import { plainName } from "./html.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { GmStateStore } from "./gm-state.ts";
import { giveCharm, heldCharms } from "./rest-items.ts";
import { museumRest } from "./museum-study.ts";
import { outpostRest } from "./outpost-rest.ts";
import { presenceOf } from "./turn-engine.ts";
import { isFacility, type ActorDocument, itemsOf } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * A character's finished rest (docs/PLAN.md 8.6, M6 part 3), on the active
 * GM's client, in the GM's chunk, in the character's queue. The caller
 * owns the character or is a GM (checked before). The owner of a bastion
 * gets its charms, the Workshop's and Noble Residence's inspiration, the
 * Sacristy's slot, the Zhentarim Travel Station's travel pace line and
 * the Artificer's Forge's extra charges (given on the resting client),
 * a studied Museum treasure's charm and the Dragonmark Outpost's level 2
 * slot as the rules allow; any character gets temp HP from the rites on
 * it. What came is told on one card.
 */
export interface RestDeps extends CircleDeps {
  readonly gm: GmStateStore;
  readonly picks: CharmPicks;
}

type RestRequest = Extract<RestAction, { action: "rest" }>;

interface RiteEffect {
  readonly disabled?: boolean;
  readonly active?: boolean;
  readonly duration?: { readonly expired?: boolean };
  getFlag(scope: string, key: string): unknown;
}

interface RestingSystem {
  readonly details?: { readonly level?: number };
  readonly attributes?: {
    readonly inspiration?: boolean;
    readonly hp?: { readonly temp?: number | null };
  };
  readonly spells?: Readonly<
    Record<string, { readonly value?: number; readonly max?: number }>
  >;
}

type Resting = ActorDocument & {
  readonly effects?: Iterable<RiteEffect>;
  readonly system: RestingSystem;
};

const T = `${MODULE_ID}.rests.card`;
const MAX_SLOT = 5;

function roomsOf(character: ActorDocument): readonly RestRoom[] {
  return itemsOf(character).flatMap((item) =>
    isFacility(item)
      ? [
          {
            id: item.id,
            subtype: roomKind(item),
            usable:
              item.system.building?.built !== false && !item.system.disabled,
            recruiting: item.system.progress.order === "recruit",
          },
        ]
      : [],
  );
}

function slotsOf(character: Resting): readonly SlotState[] {
  return Array.from({ length: MAX_SLOT }, (_, i) => {
    const slot = character.system.spells?.[`spell${String(i + 1)}`];
    return { level: i + 1, value: Number(slot?.value), max: Number(slot?.max) };
  });
}

async function applyGrant(
  character: Resting,
  grant: OwnerGrant,
  deps: RestDeps,
): Promise<readonly string[]> {
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(`${T}.${key}`, data);
  const lines: string[] = [];
  for (const charm of grant.charms) {
    const item = await giveCharm(character, charm.key, charm.facilityId, deps);
    if (item) lines.push(l("charm", { charm: item.name }));
  }
  if (grant.inspiration || grant.noble) {
    await character.update({ "system.attributes.inspiration": true });
    lines.push(l(grant.noble ? "noble" : "inspiration"));
  }
  if (grant.slot !== null) {
    const key = `spell${String(grant.slot)}`;
    const slot = character.system.spells?.[key];
    const value = Math.min(Number(slot?.max), Number(slot?.value) + 1);
    await character.update({ [`system.spells.${key}.value`]: value });
    lines.push(l("slot", { level: String(grant.slot) }));
  }
  if (grant.pace) lines.push(l("pace"));
  return lines;
}

/** The Artificer's Forge's line: the items it gave one more charge. */
function forgeLine(
  character: ActorDocument,
  ids: readonly string[],
  deps: RestDeps,
): readonly string[] {
  const names = [...new Set(ids)].flatMap((id) => {
    const item = character.items.get(id);
    return item ? [plainName(item.name)] : [];
  });
  if (names.length === 0) return [];
  return [deps.port.localize(`${T}.forge`, { items: names.join(", ") })];
}

async function ownerRest(
  character: Resting,
  bastion: ActorDocument,
  request: RestRequest,
  atBastion: boolean,
  deps: RestDeps,
): Promise<readonly string[]> {
  const marks = readRestMarks(flag(bastion, FLAG.restMarks));
  const rooms = roomsOf(character);
  const grant = ownerGrant({
    kind: request.kind,
    atBastion,
    rooms,
    held: heldCharms(character, deps.port.worldTime()).filter(isFacilityCharm),
    marks,
    inspired: character.system.attributes?.inspiration === true,
    spent: spentLevels(slotsOf(character)),
    slotPick: request.slot,
  });
  // The marks first: a grant that fails midway is never given twice.
  if (
    grant.marks.workshop !== marks.workshop ||
    grant.marks.sacristy !== marks.sacristy
  )
    await bastion.update({
      [`flags.${MODULE_ID}.${FLAG.restMarks}`]: grant.marks,
    });
  const charged = forgeCharged(atBastion, rooms, request.charged ?? []);
  return [
    ...(await applyGrant(character, grant, deps)),
    ...forgeLine(character, charged, deps),
    ...(await museumRest(
      character,
      bastion,
      { kind: request.kind, atBastion },
      deps,
    )),
    ...(await outpostRest(character, bastion, request.kind, atBastion, deps)),
  ];
}

function ritesOn(character: Resting, deps: RestDeps): readonly Rite[] {
  return [...(character.effects ?? [])].flatMap((effect) => {
    if (effect.disabled === true || effect.active === false) return [];
    if (effect.duration?.expired === true) return [];
    const rite = readRite(effect.getFlag(MODULE_ID, FLAG.rite));
    if (!rite) return [];
    const owner = deps.port.fromUuidSync(rite.ownerUuid) as
      ActorDocument | undefined;
    return [
      { kind: rite.kind, ownerLevel: Number(owner?.system.details?.level) },
    ];
  });
}

async function riteRest(
  character: Resting,
  kind: RestKind,
  atBastion: boolean,
  deps: RestDeps,
): Promise<readonly string[]> {
  const amount = restTempHp(kind, atBastion, ritesOn(character, deps));
  const current = character.system.attributes?.hp?.temp ?? 0;
  const next = tempAfter(Number.isFinite(current) ? current : 0, amount);
  if (next === null) return [];
  await character.update({ "system.attributes.hp.temp": next });
  return [deps.port.localize(`${T}.temp`, { amount: String(next) })];
}

export async function answerRest(
  character: ActorDocument,
  request: RestRequest,
  _caller: Caller,
  deps: RestDeps,
): Promise<GmAnswer> {
  const resting = character as Resting;
  const bastion = findBastionActor(character, deps.port);
  const atBastion = bastion
    ? restAtBastion(request.atBastion, presenceOf(bastion, deps))
    : false;
  const lines = [
    ...(bastion
      ? await ownerRest(resting, bastion, request, atBastion, deps)
      : []),
    ...(await riteRest(resting, request.kind, atBastion, deps)),
  ];
  if (lines.length > 0)
    await deps.port.createChatMessage(
      cardData(character, deps.port.localize(`${T}.room`), lines, deps, "rest"),
    );
  return { ok: true, value: "rested" };
}
