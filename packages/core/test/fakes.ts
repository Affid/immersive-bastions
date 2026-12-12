/**
 * Small fakes of Foundry documents for the adapters' unit tests. They
 * keep flags and system data the way Foundry does (dot paths in
 * updates), but nothing else.
 */
import { vi } from "vitest";
import type { Coins } from "../src/domain/money.ts";
import { ensureBastionActor } from "../src/foundry/bastion-actor.ts";
import type { FoundryPort } from "../src/foundry/port.ts";
import type {
  ActorDocument,
  ItemCollection,
  ItemDocument,
} from "../src/foundry/types.ts";
import {
  DELETED,
  isDeletion,
  refuseDeletionIn,
  refuseOldKey,
  replacementOf,
} from "./deletion-stand-in.ts";

type Data = Record<string, unknown>;

/** Foundry's OWNER ownership level. */
const OWNER = 3;

let nextId = 0;
export const fakeId = (): string => `id${String(++nextId)}`;

function setPath(target: Data, path: string, value: unknown): void {
  const keys = path.split(".");
  keys.forEach(refuseOldKey);
  refuseDeletionIn(path, value);
  const last = keys.pop() ?? "";
  let node = target;
  for (const key of keys) {
    if (typeof node[key] !== "object" || node[key] === null) node[key] = {};
    node = node[key] as Data;
  }
  const replacement = replacementOf(value);
  if (isDeletion(value)) Reflect.deleteProperty(node, last);
  else node[last] = replacement ? structuredClone(replacement.value) : value;
}

function applyUpdate(target: Data, changes: Data, prefix = ""): void {
  for (const [key, value] of Object.entries(changes)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      !isDeletion(value) &&
      !replacementOf(value) &&
      !key.includes(".")
    )
      applyUpdate(target, value as Data, path);
    else setPath(target, path, value);
  }
}

class FakeDocument {
  readonly id: string;
  name: string;
  flags: Data;
  system: Data;
  readonly updates: Data[] = [];

  constructor(data: Data) {
    this.id = (data._id as string | undefined) ?? fakeId();
    this.name = (data.name as string | undefined) ?? "Unnamed";
    this.flags = structuredClone((data.flags as Data | undefined) ?? {});
    this.system = structuredClone((data.system as Data | undefined) ?? {});
  }

  getFlag(scope: string, key: string): unknown {
    let node: unknown = this.flags[scope];
    for (const part of key.split(".")) {
      if (typeof node !== "object" || node === null) return undefined;
      node = (node as Data)[part];
    }
    return node;
  }

  setFlag(scope: string, key: string, value: unknown): Promise<this> {
    setPath(this.flags, `${scope}.${key}`, structuredClone(value));
    return Promise.resolve(this);
  }

  unsetFlag(scope: string, key: string): Promise<this> {
    // As Foundry does: the key's value is the deletion marker.
    setPath(this.flags, `${scope}.${key}`, DELETED);
    return Promise.resolve(this);
  }

  update(changes: Data): Promise<this> {
    this.updates.push(changes);
    const { system, flags, ...rest } = changes;
    applyUpdate(this as unknown as Data, rest);
    if (system) applyUpdate(this.system, system as Data);
    if (flags) applyUpdate(this.flags, flags as Data);
    return Promise.resolve(this);
  }
}

export class FakeItem extends FakeDocument implements ItemDocument {
  readonly documentName = "Item";
  readonly type: string;
  parent: FakeActor | null = null;
  /** The compendium pack it is in (`dnd5e.spells`), or null. */
  readonly pack: string | null;
  /** Its embedded effects' data, when it was made with some. */
  readonly effectData: Data[] | undefined;

  constructor(data: Data) {
    super(data);
    this.type = (data.type as string | undefined) ?? "loot";
    this.pack = (data.pack as string | undefined) ?? null;
    this.effectData = Array.isArray(data.effects)
      ? structuredClone(data.effects as Data[])
      : undefined;
  }

  get uuid(): string {
    if (this.parent) return `${this.parent.uuid}.Item.${this.id}`;
    return this.pack
      ? `Compendium.${this.pack}.Item.${this.id}`
      : `Item.${this.id}`;
  }

  delete(): Promise<this> {
    if (this.parent)
      this.parent.items.all.splice(this.parent.items.all.indexOf(this), 1);
    return Promise.resolve(this);
  }

  /** As Foundry's: changes the data before it is saved, with no update. */
  updateSource(changes: Data): Data {
    applyUpdate(this as unknown as Data, changes);
    return changes;
  }

  toObject(): Data {
    return structuredClone({
      _id: this.id,
      name: this.name,
      type: this.type,
      system: this.system,
      flags: this.flags,
      ...(this.effectData ? { effects: this.effectData } : {}),
    });
  }
}

class FakeItems implements ItemCollection {
  readonly all: FakeItem[] = [];
  get(id: string): FakeItem | undefined {
    return this.all.find((i) => i.id === id);
  }
  filter(test: (item: ItemDocument) => boolean): FakeItem[] {
    return this.all.filter(test);
  }
  find(test: (item: ItemDocument) => boolean): FakeItem | undefined {
    return this.all.find(test);
  }
}

export class FakeActor extends FakeDocument implements ActorDocument {
  readonly type: string;
  readonly ownership: Record<string, number>;
  readonly folder: { id: string } | null;
  readonly items = new FakeItems();
  declare system: Data & {
    currency?: Coins;
    details?: { level?: number };
  };

  constructor(data: Data) {
    super(data);
    this.type = (data.type as string | undefined) ?? "character";
    this.ownership = (data.ownership as Record<string, number> | undefined) ?? {
      default: 0,
    };
    this.folder = (data.folder as { id: string } | undefined) ?? null;
  }

  get uuid(): string {
    return `Actor.${this.id}`;
  }

  deleted = false;

  delete(): Promise<this> {
    this.deleted = true;
    return Promise.resolve(this);
  }

  addItem(data: Data): FakeItem {
    const item = new FakeItem(data);
    item.parent = this;
    this.items.all.push(item);
    return item;
  }

  createEmbeddedDocuments(
    _type: "Item",
    data: readonly object[],
  ): Promise<FakeItem[]> {
    return Promise.resolve(data.map((d) => this.addItem(d as Data)));
  }

  updateEmbeddedDocuments(
    _type: "Item",
    updates: readonly object[],
  ): Promise<unknown> {
    return Promise.all(
      updates.map(async (u) => {
        const { _id, ...rest } = u as Data;
        await this.items.get(_id as string)?.update(rest);
      }),
    );
  }
}

export interface FakeWorld {
  readonly port: FoundryPort;
  readonly actors: FakeActor[];
  readonly documents: Map<string, unknown>;
  readonly notices: { level: string; message: string }[];
  readonly messages: object[];
  /** Dice the next rolls show, one list per roll; empty rolls all 1s. */
  readonly rolls: number[][];
  time: number;
  /** Real time in ms, for telling repeated calls apart. */
  clock: number;
  gm: boolean;
  /** dnd5e's calendar is on. */
  calendar: boolean;
  /** Compendium entries players can't see. */
  readonly hidden: Set<string>;
  /** Users who are GMs; every other user id is a player. */
  readonly gmUsers: Set<string>;
  /** World actors Foundry couldn't load (failed validation). */
  readonly invalidActorIds: Set<string>;
}

/** A port over in-memory actors and documents, as a GM's client by default. */
export function fakeWorld(): FakeWorld {
  const world: FakeWorld = {
    actors: [],
    documents: new Map(),
    notices: [],
    messages: [],
    rolls: [],
    time: 1000,
    clock: 0,
    gm: true,
    calendar: false,
    hidden: new Set(),
    gmUsers: new Set(["gm1"]),
    invalidActorIds: new Set(),
    port: undefined as unknown as FoundryPort,
  };
  const port: FoundryPort = {
    worldTime: () => world.time,
    fromUuid: (uuid) => Promise.resolve(world.documents.get(uuid) ?? null),
    fromUuidSync: (uuid) => world.documents.get(uuid),
    getActor: (id) => world.actors.find((a) => a.id === id),
    actorKnown: (id) =>
      world.actors.some((a) => a.id === id) || world.invalidActorIds.has(id),
    characters: () => world.actors.filter((a) => a.type === "character"),
    groupActors: () => world.actors.filter((a) => a.type === "group"),
    isPlayer: (userId) => !world.gmUsers.has(userId),
    // Users are named by their ids here.
    ownerNames: (actor) =>
      Object.entries(actor.ownership)
        .filter(([id, level]) => id !== "default" && level >= OWNER)
        .map(([id]) => id)
        .filter((id) => !world.gmUsers.has(id)),
    staffOf: (character) =>
      world.actors.filter(
        (a) =>
          a.type === "npc" &&
          a.getFlag("immersive-bastions", "ownerUuid") === character.uuid,
      ),
    createActor: (data) => {
      const actor = new FakeActor(data as Data);
      world.actors.push(actor);
      return Promise.resolve(actor);
    },
    importActor: (uuid, data, viewers = []) => {
      const source = world.documents.get(uuid) as FakeActor | undefined;
      if (!(source instanceof FakeActor)) return Promise.resolve(undefined);
      if (viewers.length > 0 && world.hidden.has(uuid))
        return Promise.resolve(undefined);
      const actor = new FakeActor({
        name: source.name,
        type: source.type,
        system: source.system,
        ...(data as Data),
      });
      world.actors.push(actor);
      world.documents.set(actor.uuid, actor);
      return Promise.resolve(actor);
    },
    createChatMessage: (data) => {
      world.messages.push(data);
      return Promise.resolve(data);
    },
    notify: (level, message) => world.notices.push({ level, message }),
    localize: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key),
    isActiveGM: () => world.gm,
    userId: () => "user1",
    randomId: vi.fn(fakeId),
    roll: (formula) => {
      const count = Number(/^(\d+)d/.exec(formula)?.[1] ?? 1);
      const dice =
        world.rolls.shift() ?? Array.from({ length: count }, () => 1);
      const multiplier = Number(/\*\s*(\d+)/.exec(formula)?.[1] ?? 1);
      const total = dice.reduce((sum, d) => sum + d, 0) * multiplier;
      return Promise.resolve({ total, dice });
    },
    randomIndex: () => 0,
    now: () => world.clock,
    turnDays: () => 7,
    calendarOn: () => world.calendar,
  };
  return Object.assign(world, { port });
}

/** Takes an actor out of the fake world, as a deletion would. */
export function removeActor(world: FakeWorld, actor: FakeActor): void {
  world.actors.splice(world.actors.indexOf(actor), 1);
  world.documents.delete(actor.uuid);
}

/** A character in the world, with a facility of the given subtype. */
export function characterWithFacility(
  world: FakeWorld,
  subtype = "smithy",
  facilitySystem: Data = {},
): { character: FakeActor; facility: FakeItem } {
  const character = new FakeActor({
    name: "Hero",
    type: "character",
    ownership: { default: 0, player1: 3 },
    system: {
      currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
      details: { level: 9 },
    },
  });
  world.actors.push(character);
  const facility = character.addItem({
    name: "Smithy",
    type: "facility",
    system: {
      type: { value: "special", subtype },
      progress: { value: 0, max: null, order: "", paid: false },
      craft: { item: null, quantity: 1 },
      disabled: false,
      ...facilitySystem,
    },
  });
  return { character, facility };
}

/** The character's bastion actor among the fake world's actors. */
export function storageOf(
  world: FakeWorld,
  character: FakeActor,
): FakeActor | undefined {
  return world.actors.find(
    (a) => a.getFlag("immersive-bastions", "ownerUuid") === character.uuid,
  );
}

/** Creates the character's bastion actor and returns the fake. */
export async function ensureStorage(
  world: FakeWorld,
  character: FakeActor,
): Promise<FakeActor> {
  await ensureBastionActor(character, world.port);
  const storage = storageOf(world, character);
  if (!storage) throw new Error("No bastion actor");
  return storage;
}

/** The character's bastion actor, which the test expects to exist. */
export function requireStorage(
  world: FakeWorld,
  character: FakeActor,
): FakeActor {
  const storage = storageOf(world, character);
  if (!storage) throw new Error("No bastion actor");
  return storage;
}

/**
 * A recruit choice as the GM's client records it when the order is
 * issued (the bastion's order record), and as the owner left it on the
 * facility.
 */
export async function chooseRecruit(
  world: FakeWorld,
  facility: FakeItem,
  choice: object,
): Promise<void> {
  const character = facility.parent;
  if (!character) throw new Error("A facility without a character");
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag("immersive-bastions", `orderRecords.${facility.id}`, {
    entryId: null,
    order: "recruit",
    craftItem: null,
    quantity: 1,
    buildingSize: null,
    size: "",
    trade: null,
    days: 7,
    costGp: 0,
    recruit: choice,
    issuedAt: 0,
    by: "player1",
  });
  await facility.setFlag("immersive-bastions", "recruit", choice);
}

/**
 * The port as Foundry's is at `ready`: a compendium item not yet loaded
 * reads synchronously as a bare index entry, with no system data, until
 * `fromUuid` loads it.
 */
export function coldCompendium(port: FoundryPort, uuid: string): FoundryPort {
  let loaded = false;
  return {
    ...port,
    fromUuid: (asked) => {
      if (asked === uuid) loaded = true;
      return port.fromUuid(asked);
    },
    fromUuidSync: (asked) =>
      asked === uuid && !loaded
        ? { _id: "bare", name: "Bare", type: "weapon", uuid }
        : port.fromUuidSync(asked),
  };
}

/** dnd5e's number format as in English, so gold reads "2,000". */
export function stubNumberFormat(): void {
  vi.stubGlobal("dnd5e", {
    utils: { formatNumber: (n: number): string => n.toLocaleString("en-US") },
  });
}
