import type { ActorDocument } from "./types.ts";

/**
 * Foundry's globals as the adapters use them, passed in so the tests can
 * give fakes. `live-port.ts` builds the real one.
 */
export interface FoundryPort {
  /** World time, in seconds. */
  worldTime(): number;
  fromUuid(uuid: string): Promise<unknown>;
  /** A document already loaded, or undefined (compendium entries may not be). */
  fromUuidSync(uuid: string): unknown;
  getActor(id: string): ActorDocument | undefined;
  /** A world actor with this id, even one that failed validation. */
  actorKnown(id: string): boolean;
  /** World actors of the character type. */
  characters(): readonly ActorDocument[];
  /** World actors of the group type, where bastion actors are. */
  groupActors(): readonly ActorDocument[];
  /** A user of this world who isn't a GM; unknown ids are not players. */
  isPlayer(userId: string): boolean;
  /** The names of the users who own the actor, GMs left out. */
  ownerNames(actor: ActorDocument): readonly string[];
  /** The module's staff actors (hirelings, defenders) of a character. */
  staffOf(character: ActorDocument): readonly ActorDocument[];
  createActor(data: object): Promise<ActorDocument>;
  /**
   * A world copy of a compendium actor, with `data` laid over it; none
   * when the source isn't an actor, or when one of `viewers` (user ids)
   * can't see its compendium.
   */
  importActor(
    sourceUuid: string,
    data: object,
    viewers?: readonly string[],
  ): Promise<ActorDocument | undefined>;
  createChatMessage(data: object): Promise<unknown>;
  notify(level: "info" | "warn" | "error", message: string): void;
  localize(key: string, data?: Readonly<Record<string, string>>): string;
  /** Whether this client is the one GM that does shared work. */
  isActiveGM(): boolean;
  userId(): string;
  randomId(): string;
  /** Rolls a dice formula, e.g. "6d6"; each die's result and the total. */
  roll(
    formula: string,
  ): Promise<{ readonly total: number; readonly dice: readonly number[] }>;
  /** A whole number from 0 to below `count`, for random picks. */
  randomIndex(count: number): number;
  /** Real time in milliseconds, to tell repeated calls apart. */
  now(): number;
  /** dnd5e's configured length of a bastion turn, in days. */
  turnDays(): number;
  /** Whether dnd5e's calendar moves bastions day by day. */
  calendarOn(): boolean;
}
