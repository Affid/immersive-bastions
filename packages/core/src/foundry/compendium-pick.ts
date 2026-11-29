import type { Caller } from "./gm-handlers.ts";
import type { PackAccess } from "./live-packs.ts";
import type { FoundryPort } from "./port.ts";

/**
 * An item a user picked in dnd5e's Compendium Browser, as the GM's client
 * accepts it (docs/PLAN.md 8.6, 8.7): an Item of the expected type straight
 * in a compendium pack (none in the world or inside an actor) that the
 * asker sees but can't change, so it is as the GM let it be. A GM, who
 * owns every pack, may pick from any.
 */
export interface CompendiumItem {
  readonly uuid: string;
  readonly name: string;
  readonly type: string;
  readonly pack?: unknown;
  readonly parent?: unknown;
  readonly system: Readonly<Record<string, unknown>>;
}

export interface PickDeps {
  readonly port: FoundryPort;
  readonly packAccess: PackAccess;
}

export async function readCompendiumItem(
  uuid: string,
  type: string,
  caller: Caller,
  deps: PickDeps,
): Promise<CompendiumItem | "wrong-type" | "source"> {
  if (!uuid.startsWith("Compendium.")) return "source";
  const doc = (await deps.port.fromUuid(uuid)) as
    (CompendiumItem & { readonly documentName?: unknown }) | null;
  if (doc?.documentName !== "Item" || doc.type !== type) return "wrong-type";
  if (typeof doc.pack !== "string" || doc.parent) return "source";
  return caller.isGM || deps.packAccess(doc.pack, caller.id) === "see"
    ? doc
    : "source";
}
