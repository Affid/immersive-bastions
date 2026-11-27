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
  /** World actors of the character type. */
  characters(): readonly ActorDocument[];
  createActor(data: object): Promise<ActorDocument>;
  createChatMessage(data: object): Promise<unknown>;
  notify(level: "info" | "warn" | "error", message: string): void;
  localize(key: string, data?: Readonly<Record<string, string>>): string;
  /** Whether this client is the one GM that does shared work. */
  isActiveGM(): boolean;
  userId(): string;
  randomId(): string;
}
