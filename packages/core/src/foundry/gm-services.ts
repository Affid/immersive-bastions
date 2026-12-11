import { fileAll, fileCharacter, renameFolder } from "./actor-folders.ts";
import { rollBastionEvent } from "./bastion-events.ts";
import { circleDone, endVisits, passVisits } from "./circle.ts";
import { visitorsAttacked } from "./visitors.ts";
import { castCircleSpell, type CastDeps } from "./circle-cast.ts";
import { closeDueChoices } from "./event-close.ts";
import { answerChoice, type AnswerDeps } from "./event-answer.ts";
import { eventAsk } from "./event-ask.ts";
import { eventSettled } from "./event-settled.ts";
import { runChoices, type RunChoiceDeps } from "./run-choices.ts";
import { liveScrollMaker } from "./live-scroll.ts";
import { liveDrawImplement, liveLoreJournals } from "./live-journal.ts";
import { liveFolderStore } from "./live-folders.ts";
import type { OutcomeKind } from "../domain/outcomes.ts";
import { outcomeDone } from "./outcome-done.ts";
import { answerResearch, TRINKET_FILTERS } from "./research-answer.ts";
import { answerBenefit } from "./benefit-answer.ts";
import type { BenefitDeps } from "./benefit-common.ts";
import { passMeditation } from "./meditation.ts";
import { passStudy } from "./museum-study.ts";
import { passReturns } from "./undead-return.ts";
import { closeDueTrainings } from "./training-close.ts";
import { liveWeaponName } from "./live-weapons.ts";
import {
  researchCardButtons,
  wireResearchButtons,
} from "./research-buttons.ts";
import { liveBrowseActor } from "./live-env.ts";
import type { BookOutcomeDeps } from "./book-outcome-done.ts";
import type { QuestionDeps } from "./research-done.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { groveDone } from "./grove-done.ts";
import { nobleDone } from "./noble-done.ts";
import { guildDone } from "./guild-done.ts";
import type { CircleDeps } from "./circle.ts";
import { livePackAccess, liveUserOwns } from "./live-packs.ts";
import { liveWizardList } from "./live-spells.ts";
import { applySlots } from "./slot-apply.ts";
import { addStaff, type StaffAddDeps } from "./staff-add.ts";
import { removeIfSpent, sweepRestItems } from "./rest-items-sweep.ts";
import { answerRest, type RestDeps } from "./rest-answer.ts";
import { grantRite } from "./rite-grant.ts";
import { answerGift } from "./gift-answer.ts";
import { answerTheater, closeDueTheater } from "./theater-done.ts";
import { readCharmItemsSetting } from "./charm-items-setting.ts";
import { readRestAction } from "../domain/rest-answer.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { FoundryPort } from "./port.ts";
import type { SettingsStore } from "./settings.ts";
import { readSlotTableSetting } from "./slot-table-setting.ts";
import { raiseAllStorehouses, raiseStorehouses } from "./storehouse-limits.ts";
import { takeCoins } from "./take-coins.ts";
import { turnServices } from "./turn-services.ts";
import { orderChangeServices } from "./order-change-services.ts";
import { outpostAll, outpostHouse } from "./outpost-done.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";

/**
 * GM-only work (docs/PLAN.md 8.9): the root of a chunk only a GM's
 * client loads, through `gm-services-load.ts`, so none of it is in the
 * entry and players never fetch it.
 */
export const gmServices = Object.freeze({
  /** The turn log and its undo (docs/PLAN-REVERT.md). */
  ...turnServices,
  /** Cancelling and locking orders (docs/PLAN-PLAY-FIXES.md 6). */
  ...orderChangeServices,
  /** The character's loose bastion actor and staff into its folder. */
  fileCharacter: (
    character: ActorDocument,
    port: FoundryPort,
  ): Promise<number> =>
    fileCharacter(character, { port, store: liveFolderStore }),
  /** The character's folder follows its name. */
  renameFolder: (character: ActorDocument, port: FoundryPort): Promise<void> =>
    renameFolder(character, { port, store: liveFolderStore }),
  /** At the GM's login: every character's loose actors into its folder. */
  fileAll: (
    characters: readonly ActorDocument[],
    port: FoundryPort,
    onError: (error: unknown) => void,
  ): Promise<void> =>
    fileAll(characters, { port, store: liveFolderStore, onError }),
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
  /** A character's Storehouses raised to its level's limits. */
  raiseStorehouses,
  /** At the GM's login: every character's Storehouses. */
  raiseAllStorehouses,
  /** A Teleportation Circle's recruit: the roll, a visit, its card. */
  circleDone,
  /** Visits lose an advance's days; those that end get a card. */
  passVisits,
  /** An attack ends every visit. */
  endVisits,
  /** An attack sends the rooms' visitors away (docs/PLAN.md 8.13). */
  visitorsAttacked,
  /** A Necropolis's undead lose an advance's days; those due rise (docs/PLAN.md 8.13). */
  passReturns,
  /** A Guildhall's assignment: the gold, the barrels or a card for the GM. */
  guildDone,
  /** The Emerald Enclave Grove's recruit: the d2, the creature, a card (8.13). */
  groveDone,
  /** A Noble Residence's recruit: the d2, the news for the GM, a card. */
  nobleDone: (
    facility: FacilityItem,
    deps: Omit<QuestionDeps, "journals">,
  ): Promise<void> =>
    nobleDone(facility, { ...deps, journals: liveLoreJournals }),
  /** An order's own outcome: research, winnings, Empower, book rooms. */
  outcomeDone: (
    facility: FacilityItem,
    kind: OutcomeKind,
    deps: Omit<BookOutcomeDeps, "journals" | "drawImplement">,
  ): Promise<void> =>
    outcomeDone(facility, kind, {
      ...deps,
      journals: liveLoreJournals,
      drawImplement: liveDrawImplement,
    }),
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
  /** A GM answers, drops or picks waiting research (a request, 8.6). */
  answerResearch,
  /** A benefit asked for: pour, meditate, stop, train (a request, 8.6). */
  answerBenefit: (
    owned: Owned,
    raw: unknown,
    caller: Caller,
    deps: Omit<BenefitDeps, "weaponName">,
  ): Promise<GmAnswer> =>
    answerBenefit(owned, raw, caller, { ...deps, weaponName: liveWeaponName }),
  /** Before an advance: Fortify Self's days, its void or its benefit. */
  passMeditation,
  /** At a turn's end: training choices of an earlier turn lapse. */
  closeTrainings: closeDueTrainings,
  /** A charm or Theater die the module gave, removed once spent (M6 part 3). */
  removeIfSpent,
  /** Every character's charms and dice that have ended, removed. */
  sweepRestItems,
  /** At a turn's end: the Theater's choices of an earlier turn lapse. */
  closeTheater: closeDueTheater,
  /** The owner's answer to the Observatory's or Theater's choice. */
  answerRestChoice: (
    owned: Owned,
    raw: unknown,
    caller: Caller,
    deps: CircleDeps & { readonly settings: SettingsStore },
  ): Promise<GmAnswer> => {
    const answer = readRestAction(raw);
    if (answer?.characterUuid !== owned.character.uuid)
      return Promise.resolve(refused("malformed"));
    if (answer.action === "theater")
      return answerTheater(owned, answer, caller, deps);
    if (answer.action !== "gift") return Promise.resolve(refused("malformed"));
    return answerGift(owned, answer, caller, {
      ...deps,
      picks: readCharmItemsSetting(deps.settings),
    });
  },
  /** A recorded Empower's rite on its character (M6 part 3). */
  grantRite,
  /** A character's finished rest (a request, M6 part 3). */
  answerRest: (
    character: ActorDocument,
    raw: unknown,
    caller: Caller,
    deps: Omit<RestDeps, "picks"> & { readonly settings: SettingsStore },
  ): Promise<GmAnswer> => {
    const request = readRestAction(raw);
    if (request?.action !== "rest" || request.characterUuid !== character.uuid)
      return Promise.resolve(refused("malformed"));
    return answerRest(character, request, caller, {
      ...deps,
      picks: readCharmItemsSetting(deps.settings),
    });
  },
  /** A research card's buttons, drawn for a GM (8.6). */
  researchCardButtons,
  /** Wires the GM's research buttons in a window (8.6). */
  wireResearchButtons,
  /** The GM picks the Trophy Room's trinket in dnd5e's browser. */
  browseTrinket: (): Promise<string | null> => liveBrowseActor(TRINKET_FILTERS),
  /** An event's entry was paid or waived: its choice ends. */
  eventSettled,
  /** A run's stop: the GM answers the choices a week left. */
  runChoices: (
    characters: readonly ActorDocument[],
    before: ReadonlySet<string>,
    deps: Omit<RunChoiceDeps, "ask">,
  ): Promise<"go" | "stop"> =>
    runChoices(characters, before, { ...deps, ask: eventAsk }),
  /** A free hireling place filled: Hire or Add an NPC (a request). */
  staffAdd: (
    owned: Owned,
    raw: unknown,
    caller: Caller,
    deps: Omit<StaffAddDeps, "userOwns" | "packAccess">,
  ): Promise<GmAnswer> =>
    addStaff(owned, raw, caller, {
      ...deps,
      userOwns: liveUserOwns,
      packAccess: livePackAccess,
    }),
  /** Coins from the purse to the character (a request). */
  takeCoins,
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
  /** Before an advance: a Museum study's days (docs/PLAN.md 13, item 346). */
  passStudy,
  /** A Dragonmark Outpost's house saved: +1 renown with it, once. */
  outpostHouse,
  /** At the GM's login: the Outposts' renown still owed. */
  outpostAll,
});

export type GmServices = typeof gmServices;
