import { findBastionActor, findLegacyBastion } from "./bastion-actor.ts";
import { flag, FLAG, SCHEMA_VERSION } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Which bastions the schema migration (`migration.ts`) has to bring up
 * to date: all the entry keeps of it, so the migration itself loads
 * only when a world needs it (docs/PLAN.md 9).
 */

function needsMigration(bastion: ActorDocument): boolean {
  const version = flag(bastion, FLAG.schemaVersion);
  return typeof version !== "number" || version < SCHEMA_VERSION;
}

/**
 * The bastion to bring up to date, if any. A migrated bastion wins: a
 * schema 1 actor the owner points at then is left alone, so it can't
 * become the bastion by being migrated.
 */
export function bastionToMigrate(
  character: ActorDocument,
  port: FoundryPort,
): ActorDocument | undefined {
  const bastion =
    findBastionActor(character, port) ?? findLegacyBastion(character, port);
  return bastion && needsMigration(bastion) ? bastion : undefined;
}
