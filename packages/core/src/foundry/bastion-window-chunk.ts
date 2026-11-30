import { ledgerPart } from "./bastion-ledger.ts";
import { overviewPart } from "./bastion-overview.ts";
import { roomsPart } from "./bastion-rooms.ts";
import { createBastionWindows, type BastionWindows } from "./bastion-window.ts";
import type { ApplicationBase } from "./console-window.ts";
import { liveAsk, liveBrowseActor } from "./live-env.ts";
import { liveWizardList } from "./live-spells.ts";
import { staffPart } from "./roster-panel.ts";
import type { BastionDeps, BastionWindowDeps } from "./start.ts";

/**
 * The Bastion window with its four tabs (docs/PLAN.md 8.9): the root of
 * the chunk the window loads from, so none of its tabs is in the entry.
 * It adds the Teleportation Circle's spell picker: dnd5e's Compendium
 * Browser and its Wizard list; and the recruit pickers' dialogs.
 */
export function bastionWindows(
  base: ApplicationBase,
  deps: BastionWindowDeps,
): BastionWindows {
  const full: BastionDeps = {
    ...deps,
    browseItem: liveBrowseActor,
    wizardList: liveWizardList,
    // The recruit pickers' dialogs, to queue a creature or troops.
    recruitDialogs: {
      browseActor: liveBrowseActor,
      confirm: deps.confirm,
      ask: liveAsk,
    },
  };
  return createBastionWindows<BastionDeps>(base, full, [
    overviewPart,
    roomsPart,
    staffPart,
    ledgerPart,
  ]);
}
