import { isDrink, type Drink } from "./modes.ts";
import { readTrainingAnswer, type TrainingAnswer } from "./trainings.ts";

/**
 * The request for a benefit (docs/PLAN.md 8.6, M6 part 2), as sent to the
 * active GM's client: pour a drink for a character, start or stop
 * Fortify Self, or say who trained. Checked again on the GM's client
 * against the rooms, modes and characters.
 */
export type BenefitAnswer =
  | {
      readonly characterUuid: string;
      readonly action: "pour";
      readonly facilityId: string;
      readonly drink: Drink;
      readonly targetUuid: string;
    }
  | {
      readonly characterUuid: string;
      readonly action: "meditate" | "stop";
      readonly facilityId: string;
    }
  | (TrainingAnswer & { readonly action: "train" });

const ID = /^[A-Za-z0-9]{1,64}$/;
const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;

const isActor = (value: unknown): value is string =>
  typeof value === "string" && ACTOR_UUID.test(value);

const isId = (value: unknown): value is string =>
  typeof value === "string" && ID.test(value);

export function readBenefitAnswer(raw: unknown): BenefitAnswer | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const p = raw as Readonly<Record<string, unknown>>;
  const { characterUuid, action, facilityId } = p;
  if (!isActor(characterUuid)) return undefined;
  if (action === "train") {
    const answer = readTrainingAnswer(p);
    return answer ? { ...answer, action } : undefined;
  }
  if (!isId(facilityId)) return undefined;
  if (action === "meditate" || action === "stop")
    return { characterUuid, action, facilityId };
  if (action !== "pour" || !isDrink(p.drink) || !isActor(p.targetUuid))
    return undefined;
  return {
    characterUuid,
    action,
    facilityId,
    drink: p.drink,
    targetUuid: p.targetUuid,
  };
}
