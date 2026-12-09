import { MODULE_ID } from "../constants.ts";
import { componentChargeGp, spellLevelCap } from "../domain/visit.ts";
import { tellOutcome } from "./chat.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { WizardList } from "./live-spells.ts";
import type { FoundryPort } from "./port.ts";
import type { Redraws } from "./turn-panel.ts";
import type { ActorDocument } from "./types.ts";
import { CIRCLE_CAST_ACTION } from "./visit-watch.ts";
import { goldText } from "./html.ts";

/**
 * "Ask for a spell" on a Teleportation Circle's card (docs/PLAN.md 8.6),
 * in the Bastion window's chunk: the owner picks a Wizard spell in dnd5e's
 * Compendium Browser, confirms what its components cost, and the GM's
 * client checks and casts it.
 */

/** What the window's chunk adds to its deps for the picker. */
export interface SpellPicker {
  /** dnd5e's Compendium Browser in selection mode: one uuid, or null. */
  readonly browseItem: (options: object) => Promise<string | null>;
  readonly wizardList: WizardList;
}

export interface SpellAskDeps extends SpellPicker {
  readonly port: FoundryPort;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  /** Foundry's yes/no dialog. */
  readonly confirm: (title: string, text: string) => Promise<boolean>;
  readonly onError: (error: unknown) => void;
}

interface PickedSpell {
  readonly name?: unknown;
  readonly system?: {
    readonly level?: unknown;
    readonly materials?: unknown;
  };
}

const T = `${MODULE_ID}.circle`;

/**
 * The browser's locked filters: spells of level 0 to `cap`, on the Wizard
 * list when the world has one. The player can't widen them.
 */
export function spellFilters(cap: number, onList: boolean): object {
  return {
    filters: {
      locked: {
        documentClass: "Item",
        types: new Set(["spell"]),
        exclusive: true,
        additional: {
          level: { min: 0, max: cap },
          ...(onList ? { spelllist: { "class:wizard": 1 } } : {}),
        },
      },
    },
  };
}

function confirmText(
  character: ActorDocument,
  spell: PickedSpell,
  port: FoundryPort,
): string {
  const level = spell.system?.level;
  const data = {
    spell: typeof spell.name === "string" ? spell.name : "",
    level: typeof level === "number" ? String(level) : "",
  };
  const gold = componentChargeGp(spell.system?.materials);
  return gold > 0
    ? port.localize(`${T}.ask.paid`, {
        ...data,
        gold: goldText(gold),
        owner: character.name,
      })
    : port.localize(`${T}.ask.free`, data);
}

async function ask(
  character: ActorDocument,
  facilityId: string,
  app: Redraws,
  deps: SpellAskDeps,
): Promise<void> {
  const { port } = deps;
  const onList = (await deps.wizardList()) !== undefined;
  const cap = spellLevelCap(character.system.details?.level ?? 1);
  const spellUuid = await deps.browseItem(spellFilters(cap, onList));
  if (!spellUuid) return;
  const spell = (await port.fromUuid(spellUuid)) as PickedSpell | null;
  if (!spell?.system) {
    port.notify("warn", port.localize(`${T}.outcome.not-spell`));
    return;
  }
  const text = confirmText(character, spell, port);
  if (!(await deps.confirm(port.localize(`${T}.ask.title`), text))) return;
  const answer = await deps.askGm(CIRCLE_CAST_ACTION, {
    characterUuid: character.uuid,
    facilityId,
    spellUuid,
  });
  tellOutcome(answer, `${T}.outcome`, port);
  await app.render();
}

/** Rooms with an ask running on this client: a second click does nothing. */
const asking = new Set<string>();

/** Asks the caster visiting the character's room for a spell. */
export async function askForSpell(
  character: ActorDocument,
  facilityId: string,
  app: Redraws,
  deps: SpellAskDeps,
): Promise<void> {
  const key = `${character.uuid}.${facilityId}`;
  if (asking.has(key)) return;
  asking.add(key);
  try {
    await ask(character, facilityId, app, deps);
  } finally {
    asking.delete(key);
  }
}
