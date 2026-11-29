import {
  MAX_ROOM_CHOICES,
  readRoomChoices,
  type RoomChoice,
} from "../domain/room-choices.ts";
import { flag, FLAG } from "./flags.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The Observatory's and Theater's choices waiting for the owner, oldest
 * first (M6 part 3): read on their own, so the Turn Console's chunk
 * reaches no request code.
 */
export interface WaitingRestChoice {
  readonly kind: "gift" | "theater";
  readonly choice: RoomChoice;
}

export function waitingRestChoices(
  bastion: ActorDocument,
): readonly WaitingRestChoice[] {
  const of = (kind: WaitingRestChoice["kind"], key: string) =>
    Object.values(readRoomChoices(flag(bastion, key), MAX_ROOM_CHOICES)).map(
      (choice) => ({ kind, choice }),
    );
  return [...of("gift", FLAG.gifts), ...of("theater", FLAG.theater)].sort(
    (a, b) => a.choice.turn - b.choice.turn,
  );
}
