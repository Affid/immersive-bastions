// What a run of the end-to-end suite leaves behind in the shared test
// world (docs/PLAN-UX.md 3.8): the module's actors (bastions, hirelings,
// defenders) whose character is gone, bastion chat cards of characters
// that are gone, and the module's character folders left empty; of
// those, only what was made since the suite started, so the owner's own
// documents (a character deleted by hand, its cards) are never touched.
// Worked out from plain rows read in the page, so it can be tested
// without Foundry; anything it can't check stays.

export interface ActorRow {
  readonly id: string;
  /** When Foundry made it (`_stats.createdTime`), if it says. */
  readonly createdTime?: number;
  readonly uuid: string;
  /** The module's `ownerUuid` flag: the character it belongs to. */
  readonly ownerUuid?: string;
  readonly folder?: string;
}

export interface MessageRow {
  readonly id: string;
  /** When Foundry made it (`_stats.createdTime`), if it says. */
  readonly createdTime?: number;
  /** The speaker's actor id, when the message names one. */
  readonly speakerActor?: string;
  /** Carries the module's flags. */
  readonly ours: boolean;
  /** One of dnd5e's bastion messages (an order, a turn, an attack). */
  readonly bastionType: boolean;
  /** The module's `actorUuid` flag on its cards. */
  readonly actorUuid?: string;
}

export interface FolderRow {
  readonly id: string;
  /** When Foundry made it (`_stats.createdTime`), if it says. */
  readonly createdTime?: number;
  /** The module's flag on a character's folder. */
  readonly ownerUuid?: string;
  /** The module's "Bastions" folder. */
  readonly root?: boolean;
  readonly parent?: string;
}

export interface WorldRows {
  readonly actors: readonly ActorRow[];
  readonly messages: readonly MessageRow[];
  readonly folders: readonly FolderRow[];
}

export interface Leftovers {
  readonly actors: readonly string[];
  readonly messages: readonly string[];
  readonly folders: readonly string[];
}

/** The variable global setup leaves the suite's start time in. */
export const SUITE_START = "IB_SUITE_START";
/** Leeway between the clocks of this process and Foundry's server. */
export const CLOCK_SLACK_MS = 10_000;

/** A world actor's uuid, which can be looked up among the rows. */
const WORLD_ACTOR = /^Actor\.[A-Za-z0-9]+$/;

/** Whether `uuid` names a world actor that is gone. */
function goneActor(uuid: string | undefined, uuids: Set<string>): boolean {
  return !!uuid && WORLD_ACTOR.test(uuid) && !uuids.has(uuid);
}

/** Made since the suite started; a row without a time wasn't. */
const madeSince = (row: { readonly createdTime?: number }, since: number) =>
  typeof row.createdTime === "number" && row.createdTime >= since;

function orphanFolders(
  rows: WorldRows,
  since: number,
  uuids: Set<string>,
  orphans: Set<string>,
): string[] {
  const stays = rows.actors.filter((a) => !orphans.has(a.id));
  return rows.folders
    .filter(
      (f) =>
        madeSince(f, since) &&
        goneActor(f.ownerUuid, uuids) &&
        !stays.some((a) => a.folder === f.id) &&
        !rows.folders.some((child) => child.parent === f.id),
    )
    .map((f) => f.id);
}

const NOTHING: Leftovers = { actors: [], messages: [], folders: [] };

/**
 * What to delete, of what was made at `since` (the suite's start, in
 * Foundry's milliseconds) or later. With no actors read, nothing: every
 * flagged document would look orphaned.
 */
export function leftovers(rows: WorldRows, since: number): Leftovers {
  if (rows.actors.length === 0) return NOTHING;
  const uuids = new Set(rows.actors.map((a) => a.uuid));
  const ids = new Set(rows.actors.map((a) => a.id));
  const actors = rows.actors
    .filter((a) => madeSince(a, since) && goneActor(a.ownerUuid, uuids))
    .map((a) => a.id);
  const messages = rows.messages
    .filter(
      (m) =>
        madeSince(m, since) &&
        (m.ours || m.bastionType) &&
        ((!!m.speakerActor && !ids.has(m.speakerActor)) ||
          (m.ours && goneActor(m.actorUuid, uuids))),
    )
    .map((m) => m.id);
  return {
    actors,
    messages,
    folders: orphanFolders(rows, since, uuids, new Set(actors)),
  };
}
