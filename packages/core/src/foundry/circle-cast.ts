import { MODULE_ID } from "../constants.ts";
import { createEntry, transition, type LedgerEntry } from "../domain/ledger.ts";
import { COPPER_PER_GOLD, deductFromPurses } from "../domain/money.ts";
import {
  checkCircleSpell,
  componentChargeGp,
  TELEPORTATION_CIRCLE,
  type CircleRefusal,
} from "../domain/visit.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { FLAG, readBastionVisits, readPresence } from "./flags.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { PackAccess } from "./live-packs.ts";
import type { SpellList, WizardList } from "./live-spells.ts";
import { applyPayment, ownCoinsAllowed, upkeepPurses } from "./payments.ts";
import type { ModuleSettings } from "./settings.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";
import { deletion } from "./deletion.ts";

/**
 * The Teleportation Circle's caster casts a spell for the owner
 * (docs/PLAN.md 8.6), on the active GM's client, in the GM's services
 * chunk, inside the character's queue: who asks was checked before. It
 * checks the visit, presence and the spell, takes the costly components'
 * price from the purse, then the owner's coins, and ends the visit.
 */

export interface CastDeps extends CircleDeps {
  readonly settings: () => ModuleSettings;
  readonly wizardList: WizardList;
  /** What the asker may do in a compendium pack. */
  readonly packAccess: PackAccess;
}

/** What the asking client is told when the request was understood. */
export type CastOutcome =
  | "cast"
  | "no-visit"
  | "away"
  | "short"
  | "short-away"
  | "source"
  | CircleRefusal;

interface CastRequest {
  readonly facilityId: string;
  readonly spellUuid: string;
}

interface Spell {
  readonly uuid: string;
  readonly name: string;
  readonly type: string;
  readonly pack?: unknown;
  readonly parent?: unknown;
  readonly system: {
    readonly level?: unknown;
    readonly identifier?: unknown;
    readonly materials?: unknown;
  };
}

const T = `${MODULE_ID}.circle`;
const FLAGS = `flags.${MODULE_ID}`;
const ID = /^[A-Za-z0-9]{1,64}$/;
/** A world or compendium uuid: `Compendium.dnd5e.spells24.Item.abc`. */
const UUID = /^[A-Za-z0-9][\w.-]{0,255}$/;

const said = (value: CastOutcome): GmAnswer => ({ ok: true, value });

function readRequest(raw: unknown): CastRequest | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { facilityId, spellUuid } = raw as Record<string, unknown>;
  return typeof facilityId === "string" &&
    ID.test(facilityId) &&
    typeof spellUuid === "string" &&
    UUID.test(spellUuid)
    ? { facilityId, spellUuid }
    : undefined;
}

function circleOf(
  character: ActorDocument,
  facilityId: string,
): FacilityItem | undefined {
  const facility = character.items.get(facilityId);
  return isFacility(facility) &&
    facility.system.type.subtype === TELEPORTATION_CIRCLE
    ? facility
    : undefined;
}

/** A visit runs, and the owner is at the bastion (a GM may ask anyway). */
function visitRefusal(
  bastion: ActorDocument,
  facilityId: string,
  caller: Caller,
): CastOutcome | undefined {
  if (!readBastionVisits(bastion)[facilityId]) return "no-visit";
  return !caller.isGM && readPresence(bastion).away ? "away" : undefined;
}

/**
 * The spell asked for: an Item of type spell straight in a compendium
 * pack (none in the world or inside an actor) that the asker sees but
 * can't change, so its level and components are as the GM let them be.
 * A GM, who owns every pack, may ask from any.
 */
async function readSpell(
  uuid: string,
  caller: Caller,
  deps: CastDeps,
): Promise<Spell | "not-spell" | "source"> {
  if (!uuid.startsWith("Compendium.")) return "source";
  const doc = (await deps.port.fromUuid(uuid)) as
    (Spell & { readonly documentName?: unknown }) | null;
  if (doc?.documentName !== "Item" || doc.type !== "spell") return "not-spell";
  if (typeof doc.pack !== "string" || doc.parent) return "source";
  return caller.isGM || deps.packAccess(doc.pack, caller.id) === "see"
    ? doc
    : "source";
}

/** On the list by uuid, or by identifier as the browser's filter matches. */
function listed(spell: Spell, list: SpellList): boolean {
  const { identifier } = spell.system;
  return (
    list.has(spell) ||
    (typeof identifier === "string" && list.identifiers.has(identifier))
  );
}

function ownerLevel(character: ActorDocument): number {
  return character.system.details?.level ?? 1;
}

function serviceEntry(
  owned: Owned,
  facilityId: string,
  costGp: number,
  deps: CastDeps,
): LedgerEntry {
  const at = deps.port.worldTime();
  const entry = createEntry({
    id: deps.port.randomId(),
    facilityId,
    source: "service",
    amountGp: costGp,
    status: "awaiting",
    createdAt: at,
  });
  return transition(entry, "paid", at, owned.character.uuid);
}

/**
 * Pays the components, the purse first, and ends the visit: the paid
 * entry, the purse and the visit change in one update. A shortfall
 * changes nothing.
 */
async function payAndEnd(
  owned: Owned,
  facilityId: string,
  costGp: number,
  deps: CastDeps,
): Promise<CastOutcome | undefined> {
  const { character, bastion } = owned;
  const purses = upkeepPurses(character, bastion, deps);
  const plan = deductFromPurses(purses, costGp * COPPER_PER_GOLD);
  if (!plan)
    return ownCoinsAllowed(bastion, deps.settings().awayPaysFromPurse)
      ? "short"
      : "short-away";
  const entry =
    costGp > 0 ? serviceEntry(owned, facilityId, costGp, deps) : undefined;
  await applyPayment(character, bastion, plan, {
    ...(entry ? { [`${FLAGS}.${FLAG.ledger}.${entry.id}`]: entry } : {}),
    [`${FLAGS}.${FLAG.visits}.${facilityId}`]: deletion(),
  });
  return undefined;
}

/** A content link Foundry draws; the name can carry no syntax of its own. */
const link = (spell: Spell): string =>
  `@UUID[${spell.uuid}]{${plainName(spell.name)}}`;

function castLines(
  owned: Owned,
  facility: FacilityItem,
  spell: Spell,
  costGp: number,
  onList: boolean | undefined,
  deps: CastDeps,
): readonly string[] {
  const l = (key: string, data?: Readonly<Record<string, string>>): string =>
    deps.port.localize(key, data);
  return [
    l(`${T}.cast`, {
      room: plainName(facility.name),
      spell: link(spell),
      level: String(spell.system.level),
      owner: plainName(owned.character.name),
    }),
    costGp > 0 ? l(`${T}.paid`, { gold: String(costGp) }) : l(`${T}.free`),
    ...(onList === undefined ? [l(`${T}.noList`)] : []),
  ];
}

async function castChecked(
  owned: Owned,
  facility: FacilityItem,
  spell: Spell,
  deps: CastDeps,
): Promise<GmAnswer> {
  const list = await deps.wizardList();
  const onList = list ? listed(spell, list) : undefined;
  const refusal = checkCircleSpell(
    { type: spell.type, level: spell.system.level },
    ownerLevel(owned.character),
    onList,
  );
  if (refusal) return said(refusal);
  const costGp = componentChargeGp(spell.system.materials);
  const short = await payAndEnd(owned, facility.id, costGp, deps);
  if (short) return said(short);
  const lines = castLines(owned, facility, spell, costGp, onList, deps);
  await deps.port.createChatMessage(
    cardData(owned.character, facility.name, lines, deps),
  );
  return said("cast");
}

/** The request `{ facilityId, spellUuid }` of the caller, for `owned`. */
export async function castCircleSpell(
  owned: Owned,
  raw: unknown,
  caller: Caller,
  deps: CastDeps,
): Promise<GmAnswer> {
  const request = readRequest(raw);
  if (!request) return refused("malformed");
  const facility = circleOf(owned.character, request.facilityId);
  if (!facility) return refused("missing");
  const blocked = visitRefusal(owned.bastion, facility.id, caller);
  if (blocked) return said(blocked);
  const spell = await readSpell(request.spellUuid, caller, deps);
  if (typeof spell === "string") return said(spell);
  return castChecked(owned, facility, spell, deps);
}
