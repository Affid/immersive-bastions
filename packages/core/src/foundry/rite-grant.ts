import { MODULE_ID } from "../constants.ts";
import { readRite, type RiteFlag } from "../domain/rest-benefits.ts";
import { SANCTUM } from "../domain/rest-rooms.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { EffectTarget } from "./benefit-effects.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import { isPlayerCharacter } from "./party.ts";
import { orderRecordOf } from "./room-store.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * A recorded Empower at a Sanctum or Demiplane (docs/PLAN.md 8.6, M6 part
 * 3), on the active GM's client, in the GM's chunk: a 7-day Active Effect
 * marking the rite, on the recorded beneficiary (a Sanctum; the owner
 * when none is named or the named one isn't a player character) or the
 * owner (a Demiplane), in place of one from the same owner on anyone. Rests read it for
 * their temp HP; Foundry and dnd5e end it.
 */
const T = `${MODULE_ID}.rests.rite`;
const RITE_DAYS = 7;
const ICONS = {
  rites: "icons/magic/holy/prayer-hands-glowing-yellow.webp",
  resilience: "icons/magic/symbols/runes-star-pentagon-blue.webp",
} as const;

type Target = EffectTarget & { readonly type?: string };
type Kind = keyof typeof ICONS;

/**
 * A Sanctum's named character when it is a player character, else the
 * owner: the flag is the owner's to write, so it can't put an effect on
 * a GM's actor.
 */
function riteTarget(
  owner: ActorDocument,
  kind: Kind,
  beneficiary: string | null,
  deps: CircleDeps,
): Target {
  const named =
    kind === "rites" && beneficiary
      ? (deps.port.fromUuidSync(beneficiary) as
          (Target & ActorDocument) | undefined)
      : undefined;
  const fits =
    named?.type === "character" && isPlayerCharacter(named, deps.port);
  return fits ? named : (owner as unknown as Target);
}

/** Removes the rites that pass `test` from everyone who has one. */
async function dropWhere(
  characters: readonly Target[],
  test: (rite: RiteFlag) => boolean,
): Promise<void> {
  for (const character of characters) {
    const effects = (character as Partial<Target>).effects ?? [];
    const old = [...effects].flatMap((effect) => {
      const rite = readRite(effect.getFlag(MODULE_ID, FLAG.rite));
      return rite && test(rite) ? [effect.id] : [];
    });
    if (old.length > 0)
      await character.deleteEmbeddedDocuments("ActiveEffect", old);
  }
}

/** Removes the rite this owner's room put on anyone before: one at a time. */
function dropOld(
  characters: readonly Target[],
  kind: Kind,
  ownerUuid: string,
): Promise<void> {
  return dropWhere(
    characters,
    (rite) => rite.kind === kind && rite.ownerUuid === ownerUuid,
  );
}

/** A cancelled Empower's rite comes off whoever has it (order changes). */
export async function dropRite(
  facility: FacilityItem,
  port: FoundryPort,
): Promise<void> {
  const ownerUuid = facility.parent?.uuid;
  if (!ownerUuid) return;
  await dropWhere(
    port.characters() as unknown as readonly Target[],
    (rite) => rite.ownerUuid === ownerUuid && rite.facilityId === facility.id,
  );
}

function riteData(
  facility: FacilityItem,
  owner: ActorDocument,
  kind: Kind,
  deps: CircleDeps,
): object {
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(`${T}.${kind}.${key}`, data);
  const level = String(owner.system.details?.level ?? 1);
  return {
    name: l("name"),
    img: ICONS[kind],
    type: "base",
    description: `<p>${escapeHtml(l("text", { owner: plainName(owner.name), level }))}</p>`,
    origin: facility.uuid,
    duration: { value: RITE_DAYS, units: "days" },
    transfer: false,
    disabled: false,
    flags: {
      [MODULE_ID]: {
        [FLAG.rite]: { kind, ownerUuid: owner.uuid, facilityId: facility.id },
      },
    },
  };
}

export async function grantRite(
  facility: FacilityItem,
  deps: CircleDeps,
): Promise<void> {
  const owner = facility.parent;
  const bastion = owner && findBastionActor(owner, deps.port);
  const record = bastion ? orderRecordOf(bastion, facility.id) : undefined;
  if (!owner || record?.order !== "empower") return;
  const kind: Kind = roomKind(facility) === SANCTUM ? "rites" : "resilience";
  const target = riteTarget(owner, kind, record.beneficiary, deps);
  const everyone = deps.port.characters() as unknown as readonly Target[];
  await dropOld(
    everyone.includes(target) ? everyone : [...everyone, target],
    kind,
    owner.uuid,
  );
  await target.createEmbeddedDocuments("ActiveEffect", [
    riteData(facility, owner, kind, deps),
  ]);
  const line = deps.port.localize(`${T}.${kind}.card`, {
    name: plainName(target.name),
  });
  await deps.port.createChatMessage(
    cardData(owner, facility.name, [line], deps, "rite"),
  );
}
