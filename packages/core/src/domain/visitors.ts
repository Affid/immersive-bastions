import { HARPER_HIDEOUT, NOBLE_RESIDENCE } from "./faerun-rooms.ts";

/**
 * Visitors a room's running order brings (docs/PLAN-FAERUN-ROOMS.md 3.2,
 * 3.3): the Harper Hideout's Harper while its Empower runs, the Noble
 * Residence's noble in its Recruit's second week. An attack sends them
 * away: the GM's client marks the room on the bastion with its order
 * record's issue time, and the order then gives nothing at its end. A
 * mark left from an older order counts for nothing.
 */
interface Stay {
  readonly order: string;
  /** The day of the order from which the visitor is there. */
  readonly from: number;
  /** The bastion turns after the order's own from which they are there. */
  readonly turns: number;
}

const STAYS: Readonly<Record<string, Stay>> = {
  [HARPER_HIDEOUT]: { order: "empower", from: 0, turns: 0 },
  // The noble arrives within the first 7 days and stays 7.
  [NOBLE_RESIDENCE]: { order: "recruit", from: 7, turns: 1 },
};

export interface Progress {
  readonly order: string;
  readonly value: number;
  readonly max: number | null;
}

/**
 * The GM's bastion turn counts of the attack and of the order's issue;
 * undefined when not known.
 */
export interface AttackTurns {
  readonly attack: number | undefined;
  readonly issued: number | undefined;
}

const UNKNOWN: AttackTurns = { attack: undefined, issued: undefined };

/**
 * Whether an attack now sends away the visitor of the room's order. A
 * turn's end advances the rooms before its event rolls, so the turn the
 * attack belongs to counts too: one in the noble's first turn leaves them
 * be at day 7 (docs/PLAN-FAERUN-ROOMS.md 9, step 8).
 */
export function visitorLeaves(
  kind: string,
  progress: Progress,
  turns: AttackTurns = UNKNOWN,
): boolean {
  const stay = Object.hasOwn(STAYS, kind) ? STAYS[kind] : undefined;
  const { attack, issued } = turns;
  return (
    progress.order === stay?.order &&
    (progress.max ?? 0) > 0 &&
    progress.value >= stay.from &&
    (attack === undefined ||
      issued === undefined ||
      attack - issued >= stay.turns)
  );
}

/** The rooms marked, by facility id: their order's issue time. */
export type Departed = Readonly<Record<string, number>>;

/** Far above any bastion's rooms; more is a forged flag. */
const MAX_MARKS = 64;
const ID = /^[A-Za-z0-9]{1,64}$/;

export function readDeparted(raw: unknown): Departed {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const marks = Object.entries(raw as Readonly<Record<string, unknown>>)
    .slice(0, MAX_MARKS)
    .filter(
      (entry): entry is [string, number] =>
        ID.test(entry[0]) &&
        typeof entry[1] === "number" &&
        Number.isFinite(entry[1]),
    );
  return Object.freeze(Object.fromEntries(marks));
}

/**
 * Whether the order recorded at `issuedAt` lost its visitor to an
 * attack; never for an order with no record.
 */
export function sentAway(
  departed: Departed,
  facilityId: string,
  issuedAt: number | undefined,
): boolean {
  return issuedAt !== undefined && Object.hasOwn(departed, facilityId)
    ? departed[facilityId] === issuedAt
    : false;
}
