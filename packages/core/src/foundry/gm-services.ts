import { rollBastionEvent } from "./bastion-events.ts";
import { circleDone, endVisits, passVisits } from "./circle.ts";
import { castCircleSpell, type CastDeps } from "./circle-cast.ts";
import { closeDueChoices } from "./event-close.ts";
import { answerChoice, type AnswerDeps } from "./event-answer.ts";
import { eventAsk } from "./event-ask.ts";
import { eventSettled } from "./event-settled.ts";
import { runChoices, type RunChoiceDeps } from "./run-choices.ts";
import { liveScrollMaker } from "./live-scroll.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import type { GmAnswer } from "./gm-request.ts";
import { guildDone } from "./guild-done.ts";
import { livePackAccess } from "./live-packs.ts";
import { liveWizardList } from "./live-spells.ts";
import { applySlots } from "./slot-apply.ts";
import type { FoundryPort } from "./port.ts";
import type { SettingsStore } from "./settings.ts";
import { readSlotTableSetting } from "./slot-table-setting.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";

/**
 * GM-only work (docs/PLAN.md 8.9): the root of a chunk only a GM's
 * client loads, through `gm-services-load.ts`, so none of it is in the
 * entry and players never fetch it.
 */
export const gmServices = Object.freeze({
  /** The stored slot table, applied to a facility that changed size. */
  applySlots: (
    facility: FacilityItem,
    deps: {
      readonly port: FoundryPort;
      readonly settings: SettingsStore;
      readonly autoStaff: boolean;
    },
  ): Promise<void> =>
    applySlots(facility, {
      port: deps.port,
      table: readSlotTableSetting(deps.settings),
      autoStaff: deps.autoStaff,
    }),
  /** A Teleportation Circle's recruit: the roll, a visit, its card. */
  circleDone,
  /** Visits lose an advance's days; those that end get a card. */
  passVisits,
  /** An attack ends every visit. */
  endVisits,
  /** A Guildhall's assignment: the gold, the barrels or a card for the GM. */
  guildDone,
  /** Rolls a character's Bastion Event and applies it (docs/PLAN.md 8.7). */
  rollEvent: rollBastionEvent,
  /** At a turn's end: choices made in an earlier turn lapse. */
  closeChoices: closeDueChoices,
  /** The owner's answer to an open event choice (a request). */
  answerChoice: (
    owned: Owned,
    raw: unknown,
    caller: Caller,
    deps: Omit<AnswerDeps, "packAccess" | "makeScroll">,
  ): Promise<GmAnswer> =>
    answerChoice(owned, raw, caller, {
      ...deps,
      packAccess: livePackAccess,
      makeScroll: liveScrollMaker,
    }),
  /** An event's entry was paid or waived: its choice ends. */
  eventSettled,
  /** A run's stop: the GM answers the choices a week left. */
  runChoices: (
    characters: readonly ActorDocument[],
    since: ReadonlyMap<string, number>,
    deps: Omit<RunChoiceDeps, "ask">,
  ): Promise<"go" | "stop"> =>
    runChoices(characters, since, { ...deps, ask: eventAsk }),
  /** The visiting caster casts a spell for the owner (a request). */
  circleCast: (
    owned: Owned,
    raw: unknown,
    caller: Caller,
    deps: Omit<CastDeps, "wizardList" | "packAccess">,
  ): Promise<GmAnswer> =>
    castCircleSpell(owned, raw, caller, {
      ...deps,
      wizardList: liveWizardList,
      packAccess: livePackAccess,
    }),
});

export type GmServices = typeof gmServices;
