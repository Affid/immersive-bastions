import {
  asksQuestion,
  questionDays,
  questionFits,
  questionKinds,
} from "../domain/order-questions.ts";
import type { NoteKind, ResearchNote } from "../domain/research.ts";
import type { HookBus } from "./completions.ts";
import { flag, FLAG } from "./flags.ts";
import { facilityOf, isReplaying } from "./orders.ts";
import type { FoundryPort } from "./port.ts";
import { issueNoted, takePass, type RecruitActivity } from "./recruit-issue.ts";
import type { GiftPick, GiftQuestion, TheaterPick } from "./rest-ask.ts";
import type { Trainee } from "../domain/trainings.ts";
import type { TraineeQuestion } from "./trainee-dialog.ts";
import type { FacilityItem } from "./types.ts";
import type { GardenChange } from "../domain/modes.ts";
import type { GardenQuestion } from "./garden-ask.ts";
import type { ConstructQuestion } from "./construct-pick.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * Research at a lore room asks its note first (docs/PLAN.md 8.6): the
 * Library's or Archive's topic, the Trophy Room's topic or trinket hunt,
 * the Pub's creature to look for; so does the Noble Residence's Recruit,
 * its news (docs/PLAN.md 8.13). dnd5e's own use is stopped,
 * the dialog loads from the `outcome-ask` chunk, the note is saved on the
 * facility, and the order is issued as the recruit pickers do
 * (recruit-issue.ts).
 */
export interface NoteQuestion {
  /** The room's name. */
  readonly room: string;
  readonly kinds: readonly NoteKind[];
}

/** A character offered in a dialog. */
export interface Choosable {
  readonly uuid: string;
  readonly name: string;
}

/** The player's dialogs of M6's outcomes, in the `outcome-ask` chunk. */
export interface OutcomeAsk {
  /** The note for an asked order, or null when closed. */
  readonly askNote: (
    question: NoteQuestion,
    port: FoundryPort,
  ) => Promise<ResearchNote | null>;
  /** Who trained, with their picks; null when closed (M6 part 2). */
  readonly askTrainees: (
    question: TraineeQuestion,
    port: FoundryPort,
  ) => Promise<readonly Trainee[] | null>;
  /** The Observatory's charm and who gets it; null when closed (M6 part 3). */
  readonly askGift: (
    question: GiftQuestion,
    port: FoundryPort,
  ) => Promise<GiftPick | null>;
  /** The Theater's contributors and successes; null when closed. */
  readonly askTheater: (
    question: GiftQuestion,
    port: FoundryPort,
  ) => Promise<TheaterPick | null>;
  /** A Garden's Change: which garden, which type; null when closed. */
  readonly askGarden: (
    question: GardenQuestion,
    port: FoundryPort,
  ) => Promise<GardenChange | null>;
  /** Who drinks a pint: one of the characters offered, or null. */
  readonly askDrinker: (
    question: {
      readonly drink: string;
      readonly characters: readonly Choosable[];
    },
    port: FoundryPort,
  ) => Promise<string | null>;
  /** The Construct Forge's construct: its id, or null when closed. */
  readonly askConstruct: (
    question: ConstructQuestion,
    port: FoundryPort,
  ) => Promise<string | null>;
}

export interface ResearchAskDeps {
  readonly port: FoundryPort;
  readonly onError: (error: unknown) => void;
  /** Loads the `outcome-ask` chunk. */
  readonly outcomeAsk: () => Promise<OutcomeAsk>;
}

/** Facilities whose question is open, so a double click asks once. */
const asking = new Set<string>();

async function askAndIssue(
  activity: RecruitActivity,
  order: string,
  facility: FacilityItem,
  deps: ResearchAskDeps,
): Promise<void> {
  const kind = roomKind(facility);
  const ask = await deps.outcomeAsk();
  const note = await ask.askNote(
    { room: facility.name, kinds: questionKinds(kind, order) },
    deps.port,
  );
  if (!note || !questionFits(kind, order, note)) return;
  const days = questionDays(kind, order, deps.port.turnDays());
  await issueNoted(
    activity,
    facility,
    FLAG.researchNote,
    note,
    { days, gold: 0 },
    deps.port,
  );
}

/** Stops research at a lore room, or a noble's Recruit, to ask first. */
export function installResearchAsk(
  hooks: HookBus,
  deps: ResearchAskDeps,
): void {
  hooks.on(
    "dnd5e.preUseActivity",
    (
      activity: RecruitActivity,
      _usage: unknown,
      dialog?: { readonly configure?: boolean },
    ) => {
      const facility = facilityOf(activity);
      if (!facility || !activity.order) return undefined;
      if (!asksQuestion(roomKind(facility), activity.order)) return undefined;
      // A room settling after a move asks nothing (docs/PLAN.md 13, item 347).
      if (flag(facility, FLAG.unsettled) === true) return undefined;
      // A use without dnd5e's dialog (a macro, another module) isn't asked:
      // its research or news waits for the GM with no topic.
      if (dialog?.configure === false) return undefined;
      // A run replays a queued order with its note already saved.
      if (takePass(facility) || isReplaying(facility.uuid)) return undefined;
      if (asking.has(facility.uuid)) return false;
      asking.add(facility.uuid);
      askAndIssue(activity, activity.order, facility, deps)
        .catch(deps.onError)
        .finally(() => asking.delete(facility.uuid));
      return false;
    },
  );
}
