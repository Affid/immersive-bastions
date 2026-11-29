import { MODULE_ID } from "../constants.ts";
import { pickOf, type CharmPicks } from "../domain/charm-items.ts";
import {
  CHARM_SPECS,
  charmExpiry,
  isExpired,
  readRestItemFlag,
  type CharmKey,
  type RestItemFlag,
} from "../domain/charms.ts";
import type { TheaterFaces } from "../domain/theater.ts";
import { FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import { itemsOf, type ActorDocument, type ItemDocument } from "./types.ts";

/**
 * Charms and Theater dice as items (docs/PLAN.md 8.6, M6 part 3), made on
 * the active GM's client, in the GM's chunk. A charm is the GM's pick
 * when there is one, else built here: a dnd5e charm feat casting dnd5e's
 * SRD spell with no slot, or copying dnd5e's SRD potion. Each carries the
 * module's flag, which the watch reads to remove it when spent or
 * expired.
 */
export const SPELLS_PACK = "Compendium.dnd5e.spells24.Item";
export const POTIONS_PACK = "Compendium.dnd5e.equipment24.Item";

export interface RestItemDeps {
  readonly port: Pick<
    FoundryPort,
    "fromUuid" | "localize" | "randomId" | "worldTime" | "notify"
  >;
  readonly picks: CharmPicks;
}

type Data = Record<string, unknown>;

const T = `${MODULE_ID}.rests`;

const ICONS: Readonly<Record<CharmKey, string>> = {
  arcaneStudy: "icons/magic/symbols/runes-carved-stone-red.webp",
  sanctuary: "icons/magic/symbols/runes-carved-stone-purple.webp",
  reliquary: "icons/magic/symbols/circled-gem-pink.webp",
  sanctum: "icons/magic/symbols/rune-sigil-green.webp",
  observatory: "icons/magic/symbols/runes-carved-stone-green.webp",
  darkvision: "icons/magic/perception/eye-ringed-green.webp",
  heroism: "icons/commodities/materials/orb-tassle-blue-yellow.webp",
  vitality: "icons/magic/life/heart-area-circle-red-green.webp",
};
const DIE_ICON = "icons/sundries/gaming/dice-runed-brown.webp";

export function restItemOf(item: ItemDocument): RestItemFlag | undefined {
  return readRestItemFlag(item.getFlag(MODULE_ID, FLAG.restItem));
}

/** The module's charms the actor holds that haven't ended. */
export function heldCharms(
  actor: ActorDocument,
  now: number,
): readonly CharmKey[] {
  return itemsOf(actor).flatMap((item) => {
    const flag = restItemOf(item);
    return flag?.kind === "charm" && !isExpired(flag, now) ? [flag.key] : [];
  });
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

function charmShell(
  key: CharmKey,
  uses: number,
  deps: RestItemDeps,
): { readonly name: string; readonly img: string; readonly system: Data } {
  const l = (part: string): string =>
    deps.port.localize(`${T}.charm.${key}.${part}`);
  return {
    name: l("name"),
    img: ICONS[key],
    system: {
      type: { value: "supernaturalGift", subtype: "charm" },
      description: { value: `<p>${escapeHtml(l("text"))}</p>` },
      uses: { max: String(uses), spent: 0, recovery: [] },
    },
  };
}

function castActivity(spellId: string, noMaterial: boolean, id: string): Data {
  return {
    _id: id,
    type: "cast",
    activation: { type: "action" },
    consumption: { spellSlot: false, ...usesOne },
    spell: {
      uuid: `${SPELLS_PACK}.${spellId}`,
      properties: noMaterial ? ["material"] : [],
      spellbook: true,
    },
  };
}

const isRecord = (value: unknown): value is Data =>
  typeof value === "object" && value !== null && !Array.isArray(value);

async function loadObject(
  uuid: string,
  deps: RestItemDeps,
): Promise<Data | undefined> {
  const doc = (await deps.port.fromUuid(uuid)) as {
    toObject?: () => unknown;
  } | null;
  const data = typeof doc?.toObject === "function" ? doc.toObject() : null;
  return isRecord(data) ? data : undefined;
}

/** A potion's activities, each using the charm's one use, effects linked. */
function potionActivities(potion: Data, effects: readonly Data[]): Data {
  const system = isRecord(potion.system) ? potion.system : {};
  const source = isRecord(system.activities) ? system.activities : {};
  const links = effects.map((e) => ({ _id: e._id }));
  return Object.fromEntries(
    Object.entries(source).map(([id, raw]) => {
      const activity = isRecord(raw) ? raw : {};
      const own = Array.isArray(activity.effects) ? activity.effects : [];
      return [
        id,
        {
          ...activity,
          consumption: usesOne,
          effects: own.length > 0 ? own : links,
        },
      ];
    }),
  );
}

async function potionCharm(
  key: CharmKey,
  potionId: string,
  deps: RestItemDeps,
): Promise<Data> {
  const shell = charmShell(key, 1, deps);
  const potion = await loadObject(`${POTIONS_PACK}.${potionId}`, deps);
  if (!potion)
    deps.port.notify("warn", deps.port.localize(`${T}.potionMissing`));
  const effects = (Array.isArray(potion?.effects) ? potion.effects : [])
    .filter(isRecord)
    .filter((e) => e.transfer !== true);
  return {
    ...shell,
    type: "feat",
    system: {
      ...shell.system,
      activities: potion ? potionActivities(potion, effects) : {},
    },
    effects,
  };
}

function builtCharm(key: CharmKey, deps: RestItemDeps): Promise<Data> {
  const spec = CHARM_SPECS[key];
  if (spec.kind === "potion") return potionCharm(key, spec.potionId, deps);
  const shell = charmShell(key, spec.uses, deps);
  const id = deps.port.randomId();
  return Promise.resolve({
    ...shell,
    type: "feat",
    system: {
      ...shell.system,
      activities: { [id]: castActivity(spec.spellId, spec.noMaterial, id) },
    },
  });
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
