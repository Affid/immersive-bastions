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
}

const STAYS: Readonly<Record<string, Stay>> = {
  [HARPER_HIDEOUT]: { order: "empower", from: 0 },
  // The noble arrives within the first 7 days and stays 7.
  [NOBLE_RESIDENCE]: { order: "recruit", from: 7 },
};

export interface Progress {
  readonly order: string;
  readonly value: number;
  readonly max: number | null;
}

/** Whether an attack now sends away the visitor of the room's order. */
export function visitorLeaves(kind: string, progress: Progress): boolean {
  const stay = Object.hasOwn(STAYS, kind) ? STAYS[kind] : undefined;
  return (
    progress.order === stay?.order &&
    (progress.max ?? 0) > 0 &&
    progress.value >= stay.from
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

/** Whether the order recorded at `issuedAt` lost its visitor to an attack. */
export function sentAway(
  departed: Departed,
  facilityId: string,
  issuedAt: number,
): boolean {
  return Object.hasOwn(departed, facilityId)
    ? departed[facilityId] === issuedAt
    : false;
}
