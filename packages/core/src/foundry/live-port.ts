import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument } from "./types.ts";

interface LiveUser {
  readonly name: string;
  readonly isGM: boolean;
}

type OwnedActor = ActorDocument & {
  testUserPermission(user: LiveUser, level: string): boolean;
};

/** Foundry's globals, as far as the live port reads them. */
interface FoundryGlobals {
  game: {
    time: { worldTime: number };
    actors: {
      get(id: string): unknown;
      has(id: string): boolean;
      invalidDocumentIds: Set<string>;
      filter(test: (a: { type: string }) => boolean): unknown[];
      fromCompendium(document: unknown): Record<string, unknown>;
    };
    i18n: {
      localize(key: string): string;
      format(key: string, data: Record<string, string>): string;
    };
    user: { id: string; isActiveGM: boolean };
    users: {
      get(id: string): { readonly isGM: boolean } | undefined;
      filter(test: (u: LiveUser) => boolean): LiveUser[];
    };
    packs: { get(id: string): PackLike | undefined };
    settings: { get(namespace: string, key: string): unknown };
  };
  fromUuid(uuid: string): Promise<unknown>;
  fromUuidSync(uuid: string, options?: object): unknown;
  ui: {
    notifications: Record<"info" | "warn" | "error", (message: string) => void>;
  };
  foundry: {
    utils: {
      randomID(): string;
      mergeObject(original: object, other: object, options?: object): object;
    };
  };
  Actor: { implementation: { create(data: object): Promise<unknown> } };
  Roll: new (formula: string) => {
    evaluate(options?: object): Promise<{
      total: number;
      dice: readonly { results: readonly { result: number }[] }[];
    }>;
  };
  CONFIG: { Dice: { randomUniform(): number } };
  ChatMessage: { implementation: { create(data: object): Promise<unknown> } };
}

function staffOf(g: FoundryGlobals, character: ActorDocument): ActorDocument[] {
  return g.game.actors.filter(
    (a) =>
      a.type === "npc" &&
      (a as unknown as ActorDocument).getFlag(
        "immersive-bastions",
        "ownerUuid",
      ) === character.uuid,
  ) as ActorDocument[];
}

function ownerNames(g: FoundryGlobals, actor: ActorDocument): string[] {
  return g.game.users
    .filter(
      (u) => !u.isGM && (actor as OwnedActor).testUserPermission(u, "OWNER"),
    )
    .map((u) => u.name);
}

async function roll(
  g: FoundryGlobals,
  formula: string,
): Promise<{ total: number; dice: number[] }> {
  // Never prompt for manual dice in the middle of a turn.
  const rolled = await new g.Roll(formula).evaluate({
    allowInteractive: false,
  });
  return {
    total: rolled.total,
    dice: rolled.dice.flatMap((d) => d.results.map((r) => r.result)),
  };
}

const DEFAULT_TURN_DAYS = 7;

interface PackLike {
  testUserPermission(user: unknown, level: string): boolean;
}

/** Whether every one of these users who isn't a GM can see the pack. */
function seenBy(
  g: FoundryGlobals,
  packId: unknown,
  viewers: readonly string[],
): boolean {
  if (viewers.length === 0) return true;
  const pack =
    typeof packId === "string" ? g.game.packs.get(packId) : undefined;
  if (!pack) return false;
  return viewers
    .map((id) => g.game.users.get(id))
    .every(
      (user) => !user || user.isGM || pack.testUserPermission(user, "OBSERVER"),
    );
}

async function importActor(
  g: FoundryGlobals,
  uuid: string,
  data: object,
  viewers: readonly string[],
): Promise<ActorDocument | undefined> {
  const source = (await g.fromUuid(uuid)) as {
    documentName?: unknown;
    pack?: unknown;
  } | null;
  if (source?.documentName !== "Actor") return undefined;
  if (!seenBy(g, source.pack, viewers)) return undefined;
  // Foundry's own preparation: no id, folder or ownership of the source.
  const base = g.game.actors.fromCompendium(source);
  const merged = g.foundry.utils.mergeObject(base, data, { inplace: false });
  return (await g.Actor.implementation.create(merged)) as ActorDocument;
}

function turnDays(g: FoundryGlobals): number {
  const config = g.game.settings.get("dnd5e", "bastionConfiguration") as
    { duration?: unknown } | undefined;
  return typeof config?.duration === "number" && config.duration > 0
    ? config.duration
    : DEFAULT_TURN_DAYS;
}

/** The port over the running Foundry. */
export function livePort(): FoundryPort {
  const g = globalThis as unknown as FoundryGlobals;
  return {
    worldTime: () => g.game.time.worldTime,
    fromUuid: (uuid) => g.fromUuid(uuid),
    fromUuidSync: (uuid) => {
      try {
        return g.fromUuidSync(uuid, { strict: false });
      } catch {
        return undefined;
      }
    },
    getActor: (id) => g.game.actors.get(id) as ActorDocument | undefined,
    actorKnown: (id) =>
      g.game.actors.has(id) || g.game.actors.invalidDocumentIds.has(id),
    staffOf: (character) => staffOf(g, character),
    characters: () =>
      g.game.actors.filter((a) => a.type === "character") as ActorDocument[],
    groupActors: () =>
      g.game.actors.filter((a) => a.type === "group") as ActorDocument[],
    isPlayer: (userId) => {
      const user = g.game.users.get(userId);
      return user !== undefined && !user.isGM;
    },
    ownerNames: (actor) => ownerNames(g, actor),
    createActor: async (data) =>
      (await g.Actor.implementation.create(data)) as ActorDocument,
    importActor: (uuid, data, viewers = []) =>
      importActor(g, uuid, data, viewers),
    createChatMessage: (data) => g.ChatMessage.implementation.create(data),
    // Messages carry names users chose; Foundry escapes only the values
    // it formats itself, and these come formatted already.
    notify: (level, message) => {
      g.ui.notifications[level](escapeHtml(message));
    },
    localize: (key, data) =>
      data ? g.game.i18n.format(key, { ...data }) : g.game.i18n.localize(key),
    isActiveGM: () => g.game.user.isActiveGM,
    userId: () => g.game.user.id,
    randomId: () => g.foundry.utils.randomID(),
    roll: (formula) => roll(g, formula),
    randomIndex: (count) => Math.floor(g.CONFIG.Dice.randomUniform() * count),
    now: () => Date.now(),
    turnDays: () => turnDays(g),
    calendarOn: () => {
      const config = g.game.settings.get("dnd5e", "calendarConfig") as
        { enabled?: unknown } | undefined;
      return config?.enabled === true;
    },
  };
}
