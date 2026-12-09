import { MODULE_ID } from "../constants.ts";
import { pickOf, type CharmPicks } from "../domain/charm-items.ts";
import {
  charmExpiry,
  isExpired,
  isSpent,
  readRestItemFlag,
  type CharmKey,
  type RestItemFlag,
} from "../domain/charms.ts";
import type { TheaterFaces } from "../domain/theater.ts";
import { builtCharm, isRecord, loadObject } from "./charm-build.ts";
import { FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import { itemsOf, type ActorDocument, type ItemDocument } from "./types.ts";

/**
 * Charms and Theater dice as items (docs/PLAN.md 8.6, M6 part 3), made on
 * the active GM's client, in the GM's chunk. A charm is the GM's pick
 * when there is one, else the module's own (`charm-build.ts`). Each
 * carries the module's flag, which the watch reads to remove it when
 * spent or expired. A character holds one charm of a key at a time.
 */
export interface RestItemDeps {
  readonly port: Pick<
    FoundryPort,
    "fromUuid" | "localize" | "randomId" | "worldTime" | "notify"
  >;
  readonly picks: CharmPicks;
}

type Data = Record<string, unknown>;

const T = `${MODULE_ID}.rests`;

const DIE_ICON = "icons/sundries/gaming/dice-runed-brown.webp";

export function restItemOf(item: ItemDocument): RestItemFlag | undefined {
  return readRestItemFlag(item.getFlag(MODULE_ID, FLAG.restItem));
}

const usesOf = (item: ItemDocument) =>
  (item.system as { uses?: { max?: unknown; spent?: unknown } } | null)?.uses;

/** The module's charms the actor holds, neither expired nor spent. */
function heldItems(actor: ActorDocument, now: number) {
  return itemsOf(actor).flatMap((item) => {
    const flag = restItemOf(item);
    return flag?.kind === "charm" &&
      !isExpired(flag, now) &&
      !isSpent(usesOf(item))
      ? [{ item, key: flag.key }]
      : [];
  });
}

/** The keys of the module's charms the actor holds that haven't ended. */
export function heldCharms(
  actor: ActorDocument,
  now: number,
): readonly CharmKey[] {
  return heldItems(actor, now).map((held) => held.key);
}

const usesOne = { targets: [{ type: "itemUses", value: "1" }] };

function charmFlag(key: CharmKey, facilityId: string | null, now: number) {
  return {
    [MODULE_ID]: {
      [FLAG.restItem]: {
        kind: "charm",
        key,
        facilityId,
        expiresAt: charmExpiry(key, now),
      },
    },
  };
}

const DROPPED = ["_id", "folder", "sort", "ownership", "_stats"];

/** A copy of the GM's pick; one use when it has none. */
function pickedCharm(item: Data): Data {
  const kept = Object.fromEntries(
    Object.entries(item).filter(([k]) => !DROPPED.includes(k)),
  );
  const system = isRecord(kept.system) ? kept.system : {};
  const uses = isRecord(system.uses) ? system.uses : {};
  const limited =
    uses.max !== "" && uses.max !== null && uses.max !== undefined;
  return {
    ...kept,
    system: {
      ...system,
      uses: limited ? uses : { ...uses, max: "1", spent: 0 },
    },
  };
}

/** The charm's creation data, with the module's flag. */
export async function charmItemData(
  key: CharmKey,
  facilityId: string | null,
  deps: RestItemDeps,
): Promise<object> {
  const uuid = pickOf(deps.picks, key);
  const picked = uuid ? await loadObject(uuid, deps) : undefined;
  if (uuid && !picked)
    deps.port.notify("warn", deps.port.localize(`${T}.pickMissing`, { uuid }));
  const data = picked ? pickedCharm(picked) : await builtCharm(key, deps);
  const flags = isRecord(data.flags) ? data.flags : {};
  return {
    ...data,
    flags: { ...flags, ...charmFlag(key, facilityId, deps.port.worldTime()) },
  };
}

export async function giveCharm(
  target: ActorDocument,
  key: CharmKey,
  facilityId: string | null,
  deps: RestItemDeps,
): Promise<ItemDocument | undefined> {
  const data = await charmItemData(key, facilityId, deps);
  const [item] = await target.createEmbeddedDocuments("Item", [data]);
  return item;
}

/** A charm given, or the one of that key the character already holds. */
export interface CharmGift {
  readonly held: boolean;
  readonly item: ItemDocument | undefined;
}

/**
 * The charm, unless the character holds one of that key: the DMG allows
 * one instance of a charm at a time. For the Manifest Zone and the Museum
 * (docs/PLAN-KHORVAIRE-ROOMS.md 4.7, 4.8).
 */
export async function giveCharmOnce(
  target: ActorDocument,
  key: CharmKey,
  facilityId: string | null,
  deps: RestItemDeps,
): Promise<CharmGift> {
  const held = heldItems(target, deps.port.worldTime()).find(
    (h) => h.key === key,
  );
  if (held) return { held: true, item: held.item };
  return { held: false, item: await giveCharm(target, key, facilityId, deps) };
}

/** A Theater die: one use, rolled by its activity. */
export function theaterDieData(
  faces: TheaterFaces,
  port: Pick<FoundryPort, "localize" | "randomId">,
): object {
  const data = { faces: String(faces) };
  const id = port.randomId();
  return {
    name: port.localize(`${T}.theaterDie.name`, data),
    type: "feat",
    img: DIE_ICON,
    system: {
      description: {
        value: `<p>${escapeHtml(port.localize(`${T}.theaterDie.text`, data))}</p>`,
      },
      uses: { max: "1", spent: 0, recovery: [] },
      activities: {
        [id]: {
          _id: id,
          type: "utility",
          activation: { type: "special" },
          consumption: usesOne,
          roll: {
            formula: `1d${String(faces)}`,
            name: port.localize(`${T}.theaterDie.roll`),
            prompt: false,
            visible: true,
          },
        },
      },
    },
    flags: { [MODULE_ID]: { [FLAG.restItem]: { kind: "theaterDie", faces } } },
  };
}

/** Gives a die in place of any the character still has. */
export async function giveTheaterDie(
  target: ActorDocument,
  faces: TheaterFaces,
  port: Pick<FoundryPort, "localize" | "randomId">,
): Promise<void> {
  const old = target.items.filter(
    (item) => restItemOf(item)?.kind === "theaterDie",
  );
  // The new die first, so a failure never leaves the character with none.
  await target.createEmbeddedDocuments("Item", [theaterDieData(faces, port)]);
  for (const item of old) await item.delete?.();
}
