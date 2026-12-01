import type { HookBus } from "./completions.ts";
import { flag, FLAG } from "./flags.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The module's actors go into the character's folder in "Bastions" when
 * made, and the folder follows the character's name (docs/PLAN-UX.md
 * 3.6). The active GM's client does it, from the GM's services chunk.
 */

export interface FolderWatchDeps {
  readonly hooks: HookBus;
  readonly port: FoundryPort;
  readonly services: LoadServices;
  readonly onError: (error: unknown) => void;
}

/** The character an actor made by the module belongs to. */
function ownerOf(
  actor: ActorDocument,
  port: FoundryPort,
): ActorDocument | undefined {
  const uuid = flag(actor, FLAG.owner);
  if (typeof uuid !== "string") return undefined;
  const owner = port.fromUuidSync(uuid) as ActorDocument | undefined;
  return owner?.type === "character" ? owner : undefined;
}

export function installFolderWatch(deps: FolderWatchDeps): void {
  const { hooks, port, onError } = deps;
  hooks.on(
    "createActor",
    (actor: ActorDocument, _options: unknown, userId: string) => {
      // The module makes its actors on a GM's client; a player's own stay.
      if (!port.isActiveGM() || port.isPlayer(userId)) return;
      const character = ownerOf(actor, port);
      if (!character) return;
      deps
        .services()
        .then((s) => s.fileCharacter(character, port))
        .catch(onError);
    },
  );
  hooks.on(
    "updateActor",
    (actor: ActorDocument, changes: { name?: unknown }) => {
      if (!port.isActiveGM() || actor.type !== "character") return;
      if (typeof changes.name !== "string") return;
      deps
        .services()
        .then((s) => s.renameFolder(actor, port))
        .catch(onError);
    },
  );
}
