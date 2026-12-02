import { MODULE_ID } from "../constants.ts";
import type {
  CardLook,
  EffectLook,
  FacilityLook,
  ItemLook,
  PageLook,
  Snapshot,
  StaffLook,
} from "../domain/turn-diff.ts";
import type { Coins, Json } from "../domain/turn-undo.ts";
import { flag, FLAG } from "./flags.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { FoundryPort } from "./port.ts";
import {
  isFacility,
  type ActorDocument,
  type ChatMessageDocument,
  type ItemDocument,
} from "./types.ts";

/**
 * Reads a character's bastion into a snapshot (docs/PLAN-REVERT.md 3.2),
 * before and after a bastion turn, on the active GM's client. Facilities
 * are read from their source data, never dnd5e's prepared values (a shut
 * room's derived "repair" order, a clamped progress), so the undo writes
 * back only what was stored.
 */

export interface PageDoc {
  readonly id: string;
  readonly name: string;
  readonly text?: { readonly content?: string | null } | null;
  readonly ownership: Readonly<Record<string, number>>;
  delete?(): Promise<unknown>;
}

export interface JournalDoc {
  readonly id: string;
  readonly pages: Iterable<PageDoc>;
}

export interface EffectDoc {
  readonly id: string;
  readonly name: string;
  toObject(): Record<string, unknown>;
}

export interface SnapshotEnv {
  readonly port: FoundryPort;
  readonly gm: GmStateStore;
  readonly messages: () => readonly ChatMessageDocument[];
  readonly journals: { get(id: string): JournalDoc | undefined };
}

/** The fields of a facility the undo covers (3.1). */
const FACILITY_FIELDS = [
  "progress",
  "craft",
  "trade",
  "building",
  "size",
  "disabled",
  "hirelings",
  "defenders",
] as const;

const NO_COINS: Coins = Object.freeze({ pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 });

type Rec = Readonly<Record<string, unknown>>;

const isRec = (value: unknown): value is Rec =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A plain copy, as JSON would store it. */
export function plain(value: unknown): Json {
  return value === undefined
    ? null
    : (JSON.parse(JSON.stringify(value)) as Json);
}

function coinsOf(actor: ActorDocument): Coins {
  const c = actor.system.currency;
  if (!c) return NO_COINS;
  const whole = (n: unknown): number =>
    Number.isSafeInteger(n) && (n as number) >= 0 ? (n as number) : 0;
  return {
    pp: whole(c.pp),
    gp: whole(c.gp),
    ep: whole(c.ep),
    sp: whole(c.sp),
    cp: whole(c.cp),
  };
}

/** The module's own flags on a document, read from its data. */
function moduleFlags(source: Rec): Json {
  const flags = isRec(source.flags) ? source.flags[MODULE_ID] : undefined;
  return plain(isRec(flags) ? flags : {});
}

function itemLook(item: ItemDocument): ItemLook {
  const system = isRec(item.system) ? item.system : {};
  const quantity = system.quantity;
  const container = system.container;
  return {
    name: item.name,
    type: item.type,
    quantity: Number.isSafeInteger(quantity) ? (quantity as number) : 1,
    container: typeof container === "string" ? container : null,
  };
}

function itemsOf(
  actor: ActorDocument,
  keep: (item: ItemDocument) => boolean,
): Record<string, ItemLook> {
  return Object.fromEntries(
    actor.items.filter(keep).map((item) => [item.id, itemLook(item)]),
  );
}

function facilityLook(item: ItemDocument): FacilityLook {
  const source = item.toObject();
  const system = isRec(source.system) ? source.system : {};
  const fields = Object.fromEntries(
    FACILITY_FIELDS.filter((k) => k in system).map((k) => [
      k,
      plain(system[k]),
    ]),
  );
  return {
    name: item.name,
    data: { system: fields, flags: { [MODULE_ID]: moduleFlags(source) } },
  };
}

function effectsOf(character: ActorDocument): Record<string, EffectLook> {
  const effects = (character as unknown as { effects?: Iterable<EffectDoc> })
    .effects;
  const looks: [string, EffectLook][] = [];
  for (const effect of effects ?? []) {
    const data = effect.toObject();
    const flags = moduleFlags(data);
    if (isRec(flags) && Object.keys(flags).length > 0)
      looks.push([effect.id, { name: effect.name, flags, data: plain(data) }]);
  }
  return Object.fromEntries(looks);
}

function staffOf(
  character: ActorDocument,
  port: FoundryPort,
): Record<string, StaffLook> {
  return Object.fromEntries(
    port.staffOf(character).map((actor) => {
      const flags = (actor as unknown as { flags?: Rec }).flags;
      return [actor.id, { name: actor.name, flags: moduleFlags({ flags }) }];
    }),
  );
}

/**
 * A page's text as a short hash (FNV-1a): enough to tell it changed,
 * without keeping the text in a flag the owners read.
 */
export function textHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16);
}

function pagesOf(
  bastion: ActorDocument,
  env: SnapshotEnv,
): Record<string, PageLook> {
  const id = flag(bastion, FLAG.loreJournal);
  const journal = typeof id === "string" ? env.journals.get(id) : undefined;
  if (!journal) return {};
  return Object.fromEntries(
    [...journal.pages].map((page) => [
      `${journal.id}.${page.id}`,
      {
        name: page.name,
        text: textHash(page.text?.content ?? ""),
        shown: page.ownership.default !== 0,
      },
    ]),
  );
}

/** Whether dnd5e's turn card still offers results to claim. */
function leftToClaim(message: ChatMessageDocument): boolean {
  const system = isRec(message.system) ? message.system : {};
  const items = Array.isArray(system.items) ? system.items : [];
  const gold = isRec(system.gold) ? system.gold : {};
  const goldLeft =
    typeof gold.value === "number" && gold.value > 0 && gold.claimed !== true;
  return goldLeft || items.some((i) => isRec(i) && i.claimed !== true);
}

function cardsOf(
  character: ActorDocument,
  env: SnapshotEnv,
): Record<string, CardLook> {
  return Object.fromEntries(
    env
      .messages()
      // dnd5e's own card, made on a GM's client; a player's forgery isn't.
      .filter(
        (m) =>
          m.type === "bastionTurn" &&
          m.speaker.actor === character.id &&
          m.author?.isGM === true,
      )
      .map((m) => [m.id, { left: leftToClaim(m) }]),
  );
}

/** The bastion actor's module flags, without the turn log itself. */
function bastionFlags(bastion: ActorDocument): Json {
  const all = moduleFlags({
    flags: (bastion as unknown as { flags?: Rec }).flags,
  });
  if (!isRec(all)) return {};
  return Object.fromEntries(
    Object.entries(all).filter(([key]) => key !== "turnLog"),
  );
}

export function readSnapshot(
  character: ActorDocument,
  bastion: ActorDocument,
  env: SnapshotEnv,
): Snapshot {
  return {
    flags: bastionFlags(bastion),
    purse: coinsOf(bastion),
    coins: coinsOf(character),
    bastionItems: itemsOf(bastion, () => true),
    characterItems: itemsOf(character, (item) => !isFacility(item)),
    facilities: Object.fromEntries(
      character.items.filter(isFacility).map((f) => [f.id, facilityLook(f)]),
    ),
    effects: effectsOf(character),
    staff: staffOf(character, env.port),
    gm: plain(env.gm.get(bastion.id)),
    pages: pagesOf(bastion, env),
    cards: cardsOf(character, env),
  };
}
