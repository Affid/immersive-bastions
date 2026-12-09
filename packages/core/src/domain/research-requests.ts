import { cleanText, MAX_TOPIC } from "./research.ts";

/**
 * Research waiting for the GM (docs/PLAN.md 8.6): a lore question, a
 * spies' report, an agents' report or a noble's news (docs/PLAN.md 8.13) to
 * answer in the character's lore journal, or a trinket for the GM to pick. Kept on the bastion actor, which only the GM's
 * client writes, by id; read with limits like every flag.
 */
export type RequestKind = "lore" | "spies" | "trinket" | "news" | "watch";

export interface ResearchRequest {
  readonly id: string;
  readonly kind: RequestKind;
  readonly facilityId: string;
  /** The room's name when it was made. */
  readonly room: string;
  /** The lore topic, the creature or the person; empty when none. */
  readonly topic: string;
  /** The journal page holding the question (lore and spies). */
  readonly pageUuid?: string;
  /** The GM's turn count when it was made. */
  readonly turn: number;
  /** World time when it was made. */
  readonly at: number;
}

export type ResearchRequests = Readonly<Record<string, ResearchRequest>>;

/** At most this many wait at once; more are left unread or not made. */
export const MAX_REQUESTS = 50;
const MAX_ROOM = 100;
const MAX_TURN = 1_000_000;

const KINDS: readonly RequestKind[] = [
  "lore",
  "spies",
  "trinket",
  "news",
  "watch",
];
const ID = /^[A-Za-z0-9]{1,64}$/;
const PAGE =
  /^JournalEntry\.[A-Za-z0-9]{1,64}\.JournalEntryPage\.[A-Za-z0-9]{1,64}$/;

type Raw = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isId = (value: unknown): value is string =>
  typeof value === "string" && ID.test(value);

const isKind = (value: unknown): value is RequestKind =>
  KINDS.includes(value as RequestKind);

function readText(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value.length <= max * 4
    ? cleanText(value, max)
    : undefined;
}

function scalarsOk(raw: Raw): boolean {
  return (
    isId(raw.id) &&
    isKind(raw.kind) &&
    isId(raw.facilityId) &&
    Number.isSafeInteger(raw.turn) &&
    (raw.turn as number) >= 0 &&
    (raw.turn as number) <= MAX_TURN &&
    typeof raw.at === "number" &&
    Number.isFinite(raw.at) &&
    (raw.pageUuid === undefined ||
      (typeof raw.pageUuid === "string" && PAGE.test(raw.pageUuid)))
  );
}

function readRequest(raw: unknown): ResearchRequest | undefined {
  if (!isRecord(raw) || !scalarsOk(raw)) return undefined;
  const room = readText(raw.room, MAX_ROOM);
  const topic = readText(raw.topic, MAX_TOPIC);
  if (room === undefined || topic === undefined) return undefined;
  return {
    id: raw.id as string,
    kind: raw.kind as RequestKind,
    facilityId: raw.facilityId as string,
    room,
    topic,
    ...(raw.pageUuid === undefined ? {} : { pageUuid: raw.pageUuid as string }),
    turn: raw.turn as number,
    at: raw.at as number,
  };
}

/** The waiting requests by id; broken ones and those past the cap are left out. */
export function readRequests(raw: unknown): ResearchRequests {
  if (!isRecord(raw)) return {};
  const entries = Object.entries(raw)
    .slice(0, MAX_REQUESTS)
    .flatMap(([key, value]) => {
      const request = readRequest(value);
      return request?.id === key ? [[key, request] as const] : [];
    });
  return Object.freeze(Object.fromEntries(entries));
}

/** A request by an id from a request or the page: own keys only. */
export function requestOf(
  requests: ResearchRequests,
  id: string,
): ResearchRequest | undefined {
  return Object.hasOwn(requests, id) ? requests[id] : undefined;
}

/** Whether another request may be made. */
export function hasRoomFor(requests: ResearchRequests): boolean {
  return Object.keys(requests).length < MAX_REQUESTS;
}

/** What a GM does with a waiting request. */
export type ResearchVerb = "answered" | "drop" | "pick" | "nothing";

export interface ResearchAnswer {
  readonly characterUuid: string;
  readonly requestId: string;
  readonly action: ResearchVerb;
  /** A pick's compendium item. */
  readonly uuid?: string;
}

const VERBS: readonly ResearchVerb[] = ["answered", "drop", "pick", "nothing"];
const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;
const COMPENDIUM_ITEM = /^Compendium\.[A-Za-z0-9._-]{1,200}$/;

/** The GM's request, as sent; undefined when it doesn't read. */
export function readResearchAnswer(raw: unknown): ResearchAnswer | undefined {
  if (!isRecord(raw)) return undefined;
  const { characterUuid, requestId, action, uuid } = raw;
  if (typeof characterUuid !== "string" || !ACTOR_UUID.test(characterUuid))
    return undefined;
  if (!isId(requestId) || !VERBS.includes(action as ResearchVerb))
    return undefined;
  const verb = action as ResearchVerb;
  if (verb !== "pick") return { characterUuid, requestId, action: verb };
  return typeof uuid === "string" && COMPENDIUM_ITEM.test(uuid)
    ? { characterUuid, requestId, action: verb, uuid }
    : undefined;
}

/** Questions are answered or dropped; a trinket is picked or not found. */
export function answerFits(kind: RequestKind, action: ResearchVerb): boolean {
  return kind === "trinket"
    ? action === "pick" || action === "nothing"
    : action === "answered" || action === "drop";
}
