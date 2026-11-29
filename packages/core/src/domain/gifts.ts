import {
  isChoiceId,
  MAX_ROOM_CHOICES,
  readRoomChoices,
  type RoomChoices,
} from "./room-choices.ts";

/**
 * The Observatory's Empower, Eldritch Discovery (docs/PLAN.md 8.6, M6
 * part 3): after 7 nights a die; on odd the owner picks one of three
 * charms and who gets it. The choice never lapses.
 */
export const GIFT_CHARMS = ["darkvision", "heroism", "vitality"] as const;
export type GiftCharm = (typeof GIFT_CHARMS)[number];

export { OBSERVATORY } from "./rest-rooms.ts";
export const MAX_GIFTS = MAX_ROOM_CHOICES;

const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;

export const isActorUuid = (value: unknown): value is string =>
  typeof value === "string" && ACTOR_UUID.test(value);

export function isGiftCharm(value: unknown): value is GiftCharm {
  return (
    typeof value === "string" &&
    (GIFT_CHARMS as readonly string[]).includes(value)
  );
}

/** An odd face finds a charm. */
export function giftFound(face: number): boolean {
  return Number.isInteger(face) && face % 2 === 1;
}

export function readGifts(raw: unknown): RoomChoices {
  return readRoomChoices(raw, MAX_GIFTS);
}

export interface GiftAnswer {
  readonly characterUuid: string;
  readonly choiceId: string;
  readonly charm: GiftCharm;
  readonly targetUuid: string;
}

/** The owner's pick, as sent; undefined when it doesn't read. */
export function readGiftAnswer(raw: unknown): GiftAnswer | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { characterUuid, choiceId, charm, targetUuid } = raw as Readonly<
    Record<string, unknown>
  >;
  if (!isActorUuid(characterUuid) || !isActorUuid(targetUuid)) return undefined;
  if (!isChoiceId(choiceId) || !isGiftCharm(charm)) return undefined;
  return { characterUuid, choiceId, charm, targetUuid };
}
