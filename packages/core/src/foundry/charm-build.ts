import { MODULE_ID } from "../constants.ts";
import type { EffectChange } from "../domain/benefits.ts";
import {
  CHARM_SPECS,
  type Activation,
  type CharmKey,
  type CharmSpec,
} from "../domain/charms.ts";
import { escapeHtml } from "./html.ts";
import type { RestItemDeps } from "./rest-items.ts";
import type { ItemDocument } from "./types.ts";

/**
 * The module's own charms (docs/PLAN.md 8.6, M6 part 3, and
 * docs/PLAN-KHORVAIRE-ROOMS.md 6.1), built on the active GM's client, in
 * the GM's chunk: a dnd5e charm feat with one activity, named and
 * described from the language file. A cast uses dnd5e's SRD spell with no
 * slot, a potion copies dnd5e's SRD potion; an effect while held is a
 * transferred effect, and a timed charm keeps its use's effect on the
 * item, marked, until the GM's client puts it on the holder when spent.
 */
export const SPELLS_PACK = "Compendium.dnd5e.spells24.Item";
export const POTIONS_PACK = "Compendium.dnd5e.equipment24.Item";

type Data = Record<string, unknown>;

const T = `${MODULE_ID}.rests`;

/** On a timed charm's effect: it goes on the holder when the charm is spent. */
export const CHARM_USE = "charmUse";
/** On the holder's copy: the charm's uuid, so a retry never adds another. */
export const CHARM_FROM = "charmFrom";

const icon = (path: string): string => `icons/${path}.webp`;

/** Foundry's core icons. */
export const CHARM_ICONS: Readonly<Record<CharmKey, string>> = {
  arcaneStudy: icon("magic/symbols/runes-carved-stone-red"),
  sanctuary: icon("magic/symbols/runes-carved-stone-purple"),
  reliquary: icon("magic/symbols/circled-gem-pink"),
  sanctum: icon("magic/symbols/rune-sigil-green"),
  observatory: icon("magic/symbols/runes-carved-stone-green"),
  darkvision: icon("magic/perception/eye-ringed-green"),
  heroism: icon("commodities/materials/orb-tassle-blue-yellow"),
  vitality: icon("magic/life/heart-area-circle-red-green"),
  manifestDaanvi: icon("magic/symbols/cog-shield-white-blue"),
  manifestDolurrh: icon("magic/death/skull-energy-light-purple"),
  manifestFernia: icon("magic/fire/barrier-wall-flame-ring-yellow"),
  manifestIrian: icon("magic/light/beam-rays-yellow"),
  manifestLamannia: icon("magic/nature/leaf-glow-triple-green"),
  manifestMabar: icon("magic/unholy/orb-glowing-purple"),
  manifestRisia: icon("magic/water/ice-crystal-white"),
  manifestShavarath: icon("magic/fire/dagger-rune-enchant-flame-red"),
  manifestSyrania: icon("magic/control/buff-flight-wings-blue"),
  manifestThelanis: icon("magic/nature/leaf-flower-wreath-glow-green-blue"),
  manifestXoriat: icon("magic/perception/eye-tendrils-web-purple"),
  museumArgonnessen: icon("creatures/abilities/dragon-fire-breath-orange"),
  museumAshtakala: icon("magic/death/skull-horned-goat-pentagram-red"),
  museumDhakaan: icon("magic/symbols/runes-carved-stone-yellow"),
  museumKhyber: icon("magic/perception/eye-slit-orange"),
  museumXendrik: icon("magic/control/buff-strength-muscle-damage-orange"),
};

const usesOne = { targets: [{ type: "itemUses", value: "1" }] };

export const isRecord = (value: unknown): value is Data =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export async function loadObject(
  uuid: string,
  deps: RestItemDeps,
): Promise<Data | undefined> {
  const doc = (await deps.port.fromUuid(uuid)) as {
    toObject?: () => unknown;
  } | null;
  const data = typeof doc?.toObject === "function" ? doc.toObject() : null;
  return isRecord(data) ? data : undefined;
}

interface Shell {
  readonly name: string;
  readonly img: string;
  readonly system: Data;
}

function charmShell(key: CharmKey, uses: number, deps: RestItemDeps): Shell {
  const l = (part: string): string =>
    deps.port.localize(`${T}.charm.${key}.${part}`);
  return {
    name: l("name"),
    img: CHARM_ICONS[key],
    system: {
      type: { value: "supernaturalGift", subtype: "charm" },
      description: { value: `<p>${escapeHtml(l("text"))}</p>` },
      uses: { max: String(uses), spent: 0, recovery: [] },
    },
  };
}

type CastSpec = Extract<CharmSpec, { kind: "cast" }>;

function castActivity(spec: CastSpec, id: string): Data {
  return {
    _id: id,
    type: "cast",
    activation: { type: "action" },
    consumption: { spellSlot: false, ...usesOne },
    spell: {
      uuid: `${SPELLS_PACK}.${spec.spellId}`,
      ...(spec.level ? { level: spec.level } : {}),
      properties: [...spec.free],
      spellbook: true,
    },
  };
}

/** A timed or description-only charm's use: one use, no roll. */
function useActivity(activation: Activation, id: string): Data {
  return {
    _id: id,
    type: "utility",
    activation: { type: activation },
    consumption: usesOne,
  };
}

const effectOf = (shell: Shell, changes: readonly EffectChange[]) => ({
  img: shell.img,
  type: "base",
  disabled: false,
  system: { changes: changes.map((c) => ({ ...c })) },
});

/** The effect on the holder while the charm is held, then the use's. */
function charmEffects(
  key: CharmKey,
  spec: Exclude<CharmSpec, { kind: "potion" }>,
  shell: Shell,
  deps: RestItemDeps,
): readonly Data[] {
  const held = spec.held
    ? [{ name: shell.name, ...effectOf(shell, spec.held), transfer: true }]
    : [];
  if (spec.kind !== "timed") return held;
  const use = {
    name: deps.port.localize(`${T}.charm.${key}.use`),
    ...effectOf(shell, spec.changes),
    transfer: false,
    duration: { ...spec.duration },
    flags: { [MODULE_ID]: { [CHARM_USE]: true } },
  };
  return [...held, use];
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

/** The module's own charm for this key, without its flag. */
export function builtCharm(key: CharmKey, deps: RestItemDeps): Promise<Data> {
  const spec = CHARM_SPECS[key];
  if (spec.kind === "potion") return potionCharm(key, spec.potionId, deps);
  const shell = charmShell(key, spec.kind === "cast" ? spec.uses : 1, deps);
  const id = deps.port.randomId();
  const activity =
    spec.kind === "cast"
      ? castActivity(spec, id)
      : useActivity(spec.activation, id);
  return Promise.resolve({
    ...shell,
    type: "feat",
    system: { ...shell.system, activities: { [id]: activity } },
    effects: charmEffects(key, spec, shell, deps),
  });
}

const NOT_COPIED = new Set(["_id", "start", "_stats", "sort", "folder"]);

/** A spent charm's marked effects, as new effects for its holder. */
export function useEffectsOf(item: ItemDocument): readonly Data[] {
  const effects = item.toObject().effects;
  return (Array.isArray(effects) ? effects : [])
    .filter(isRecord)
    .flatMap((e) => {
      const flags = isRecord(e.flags) ? e.flags : {};
      const own = isRecord(flags[MODULE_ID]) ? flags[MODULE_ID] : {};
      if (own[CHARM_USE] !== true) return [];
      const kept = Object.entries(e).filter(([k]) => !NOT_COPIED.has(k));
      const from = {
        ...flags,
        [MODULE_ID]: { ...own, [CHARM_FROM]: item.uuid },
      };
      return [{ ...Object.fromEntries(kept), flags: from }];
    });
}
