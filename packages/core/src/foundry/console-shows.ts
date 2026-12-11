import { MODULE_ID } from "../constants.ts";
import { FLAG } from "./flags.ts";

/** A changed document, as far as the Turn Console looks at it. */
interface Changed {
  readonly documentName?: unknown;
  readonly type?: unknown;
  readonly key?: unknown;
  readonly parent?: unknown;
  getFlag?(scope: string, key: string): unknown;
}

/** The settings the console reads: dnd5e's, the module's, compendium access. */
const SETTINGS = ["dnd5e.", `${MODULE_ID}.`, "core.compendiumConfiguration"];

const isChanged = (value: unknown): value is Changed =>
  typeof value === "object" && value !== null;

/** A character, or a character's bastion actor. */
function actorShown(actor: Changed): boolean {
  if (actor.type === "character") return true;
  return (
    actor.type === "group" &&
    actor.getFlag?.(MODULE_ID, FLAG.owner) !== undefined
  );
}

/**
 * Whether a change can alter what the Turn Console shows: a character, a
 * bastion actor, an item of theirs, a facility item of the world (the
 * setup checklist counts them), or a setting it reads. Other changes,
 * such as an NPC's hit points in combat, leave it as it is
 * (docs/PLAN.md 13, item 354). What it can't tell, it redraws for.
 */
export function consoleShows(changed: unknown): boolean {
  if (!isChanged(changed)) return true;
  switch (changed.documentName) {
    case "Setting": {
      const { key } = changed;
      return typeof key === "string" && SETTINGS.some((s) => key.startsWith(s));
    }
    case "Item":
      return isChanged(changed.parent)
        ? actorShown(changed.parent)
        : changed.type === "facility";
    case "Actor":
      return actorShown(changed);
    default:
      return true;
  }
}
