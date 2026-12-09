import { MODULE_ID } from "../constants.ts";
import type { Benefit } from "../domain/benefits.ts";
import {
  AMETHYST_DEN,
  HARPER_HIDEOUT,
  ZHENTARIM_STATION,
} from "../domain/faerun-rooms.ts";
import { DRAGONMARK_OUTPOST } from "../domain/khorvaire-rooms.ts";
import { FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";

/**
 * A benefit as an Active Effect on a character (docs/PLAN.md 8.6, M6
 * part 2), on the active GM's client, in the GM's chunk: named and
 * described from the language file, timed in hours or days so Foundry and
 * dnd5e end it (or untimed, for one with no fixed end), marked with the
 * module's flag. A new benefit replaces an earlier one of the same slot.
 */
export interface EffectDoc {
  readonly id: string;
  getFlag(scope: string, key: string): unknown;
}

export interface EffectTarget {
  readonly uuid: string;
  readonly name: string;
  readonly effects: Iterable<EffectDoc>;
  createEmbeddedDocuments(
    type: "ActiveEffect",
    data: readonly object[],
  ): Promise<unknown>;
  deleteEmbeddedDocuments(
    type: "ActiveEffect",
    ids: readonly string[],
  ): Promise<unknown>;
}

export interface EffectSource {
  readonly facilityUuid: string;
  readonly bastionId: string;
}

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const ICONS: Readonly<Record<Benefit["kind"], string>> = {
  drink: "icons/consumables/drinks/alcohol-beer-stein-wooden-brown.webp",
  training: "icons/skills/melee/hand-grip-sword-orange.webp",
  fortify: "icons/magic/defensive/barrier-shield-dome-blue-purple.webp",
  room: "icons/magic/perception/eye-ringed-green.webp",
};

/** A book room's benefit gets an icon of its own (Foundry core icons). */
const ROOM_ICONS: ReadonlyMap<string, string> = new Map([
  [AMETHYST_DEN, "icons/magic/defensive/shield-hex-purple.webp"],
  [HARPER_HIDEOUT, "icons/tools/instruments/harp-white.webp"],
  [ZHENTARIM_STATION, "icons/tools/navigation/compass-worn-copper.webp"],
  [DRAGONMARK_OUTPOST, "icons/magic/symbols/rune-sigil-horned-blue.webp"],
]);

const iconOf = (benefit: Benefit): string =>
  (benefit.kind === "room" ? ROOM_ICONS.get(benefit.name) : undefined) ??
  ICONS[benefit.kind];

const T = `${MODULE_ID}.benefits`;

/** The effect's creation data; `detail` names the skill, weapon or saves. */
export function effectData(
  benefit: Benefit,
  source: EffectSource,
  l: Localize,
  detail?: string,
): {
  readonly name: string;
  readonly img: string;
  readonly description: string;
  readonly [key: string]: unknown;
} {
  const data = detail ? { detail } : undefined;
  const id = `${benefit.kind}.${benefit.name}`;
  return {
    name: l(`${T}.name.${id}`, data),
    img: iconOf(benefit),
    type: "base",
    description: `<p>${escapeHtml(l(`${T}.text.${id}`, data))}</p>`,
    origin: source.facilityUuid,
    ...(benefit.duration ? { duration: { ...benefit.duration } } : {}),
    system: { changes: benefit.changes.map((c) => ({ ...c })) },
    transfer: false,
    disabled: false,
    flags: {
      [MODULE_ID]: {
        [FLAG.benefit]: { slot: benefit.slot, bastionId: source.bastionId },
      },
    },
  };
}

const slotOf = (effect: EffectDoc): unknown =>
  (effect.getFlag(MODULE_ID, FLAG.benefit) as { slot?: unknown } | undefined)
    ?.slot;

/**
 * Puts the benefit on the character, in place of one of the same slot;
 * with `keepLive`, a live one stays and nothing is put (false).
 */
export async function applyBenefit(
  target: EffectTarget,
  benefit: Benefit,
  source: EffectSource,
  l: Localize,
  options: { readonly detail?: string; readonly keepLive?: boolean } = {},
): Promise<boolean> {
  const old = [...target.effects]
    .filter((effect) => slotOf(effect) === benefit.slot)
    .map((effect) => effect.id);
  if (old.length > 0 && options.keepLive) return false;
  if (old.length > 0) await target.deleteEmbeddedDocuments("ActiveEffect", old);
  await target.createEmbeddedDocuments("ActiveEffect", [
    effectData(benefit, source, l, options.detail),
  ]);
  return true;
}
