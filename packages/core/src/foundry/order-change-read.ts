/**
 * A request to change orders (docs/PLAN-PLAY-FIXES.md 6), read on the
 * active GM's client: whose orders, what to do (`back` takes an open
 * Maintain back), which facility, and a GM's choice to refund. Anything
 * else is malformed.
 */
const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;
const ID = /^[A-Za-z0-9]{1,64}$/;
const HOWS = ["cancel", "lock", "unlock", "back"] as const;

export type OrderChangeHow = (typeof HOWS)[number];

export interface OrderChange {
  readonly characterUuid: string;
  readonly how: OrderChangeHow;
  /** The facility whose order to cancel; locks take every one. */
  readonly facilityId: string | null;
  /** A GM's choice; null leaves it to the order's progress. */
  readonly refund: boolean | null;
}

const isHow = (value: unknown): value is OrderChangeHow =>
  (HOWS as readonly unknown[]).includes(value);

export function readOrderChange(raw: unknown): OrderChange | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { characterUuid, how, facilityId, refund } = raw as Readonly<
    Record<string, unknown>
  >;
  if (typeof characterUuid !== "string" || !ACTOR_UUID.test(characterUuid))
    return undefined;
  if (!isHow(how)) return undefined;
  const facility =
    typeof facilityId === "string" && ID.test(facilityId) ? facilityId : null;
  if (how === "cancel" && !facility) return undefined;
  return {
    characterUuid,
    how,
    facilityId: facility,
    refund: typeof refund === "boolean" ? refund : null,
  };
}
