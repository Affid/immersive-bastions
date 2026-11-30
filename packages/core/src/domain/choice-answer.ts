import type { ChoiceKind } from "./event-choices.ts";

/**
 * The owner's answer to an open event choice (docs/PLAN.md 8.7), as the
 * asking client sends it. Read here with limits; the GM's client then
 * checks it against the bastion as it is.
 */

/** A defender slot ticked for Request for Aid: a room's entry by index. */
export interface DefenderPick {
  readonly facilityId: string;
  /** Its index in the room's `system.defenders.value`. */
  readonly index: number;
  /** The actor that entry held when the dialog drew it. */
  readonly actorUuid: string;
}

export type ChoiceAnswer =
  | { readonly how: "decline" }
  | {
      readonly how: "send";
      readonly picks: readonly DefenderPick[];
      readonly mercenaries: number;
    }
  | { readonly how: "potion"; readonly itemUuid: string }
  | { readonly how: "scroll"; readonly spellUuid: string }
  | { readonly how: "take"; readonly pick: 0 | 1 }
  | { readonly how: "apply" };

export type AnswerHow = ChoiceAnswer["how"];

/** At most this many defenders (and this many mercenaries) in one send. */
export const MAX_PICKS = 64;

const ID = /^[A-Za-z0-9]{1,64}$/;
const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;
const COMPENDIUM_UUID = /^Compendium\.[A-Za-z0-9_.-]{1,200}$/;

const FITS: Readonly<Record<ChoiceKind, readonly AnswerHow[]>> = {
  opportunity: ["decline"],
  aid: ["send", "decline"],
  discovery: ["potion", "scroll", "decline"],
  peace: ["take"],
  bribe: ["decline"],
  held: ["apply", "decline"],
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isCount = (value: unknown, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;

function readPick(value: unknown): DefenderPick | undefined {
  if (!isRecord(value)) return undefined;
  const { facilityId, index, actorUuid } = value;
  const ok =
    typeof facilityId === "string" &&
    ID.test(facilityId) &&
    isCount(index, MAX_PICKS - 1) &&
    typeof actorUuid === "string" &&
    ACTOR_UUID.test(actorUuid);
  return ok ? { facilityId, index, actorUuid } : undefined;
}

function readPicks(value: unknown): readonly DefenderPick[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_PICKS) return undefined;
  const picks = value.map(readPick);
  if (picks.some((p) => p === undefined)) return undefined;
  const read = picks as DefenderPick[];
  const keys = new Set(read.map((p) => `${p.facilityId}.${String(p.index)}`));
  return keys.size === read.length ? read : undefined;
}

function readSend(v: Record<string, unknown>): ChoiceAnswer | undefined {
  const picks = readPicks(v.picks);
  const mercenaries = v.mercenaries ?? 0;
  if (!picks || !isCount(mercenaries, MAX_PICKS)) return undefined;
  if (picks.length + mercenaries === 0) return undefined;
  return { how: "send", picks, mercenaries };
}

const compendiumUuid = (value: unknown): value is string =>
  typeof value === "string" && COMPENDIUM_UUID.test(value);

export function readAnswer(raw: unknown): ChoiceAnswer | undefined {
  if (!isRecord(raw)) return undefined;
  switch (raw.how) {
    case "decline":
      return { how: "decline" };
    case "apply":
      return { how: "apply" };
    case "send":
      return readSend(raw);
    case "potion":
      return compendiumUuid(raw.itemUuid)
        ? { how: "potion", itemUuid: raw.itemUuid }
        : undefined;
    case "scroll":
      return compendiumUuid(raw.spellUuid)
        ? { how: "scroll", spellUuid: raw.spellUuid }
        : undefined;
    case "take":
      return raw.pick === 0 || raw.pick === 1
        ? { how: "take", pick: raw.pick }
        : undefined;
    default:
      return undefined;
  }
}

/** Whether a choice of this kind takes this answer. */
export function answerFits(kind: ChoiceKind, how: AnswerHow): boolean {
  return FITS[kind].includes(how);
}

/** How many defenders a send names: ticked slots plus mercenaries. */
export function sentCount(
  answer: Extract<ChoiceAnswer, { how: "send" }>,
): number {
  return answer.picks.length + answer.mercenaries;
}
