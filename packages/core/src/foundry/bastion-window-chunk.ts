import { summarize } from "../domain/next-steps.ts";
import { guidePart } from "./bastion-guide.ts";
import { headerHtml } from "./bastion-header.ts";
import { historyPart } from "./bastion-history.ts";
import { ledgerPart } from "./bastion-ledger.ts";
import { planPart } from "./bastion-plan.ts";
import { overviewPart } from "./bastion-overview.ts";
import { roomsPart } from "./bastion-rooms.ts";
import { createBastionWindows, type BastionWindows } from "./bastion-window.ts";
import type { ApplicationBase } from "./console-window.ts";
import { liveWorldDate } from "./history-date.ts";
import { liveAsk, liveBrowseActor } from "./live-env.ts";
import { liveForm } from "./live-form.ts";
import { liveNpcs } from "./live-npcs.ts";
import { liveWizardList } from "./live-spells.ts";
import {
  drawRoomsLoader,
  liveViewedScene,
  watchRooms,
} from "./room-draw-live.ts";
import { staffPart } from "./roster-panel.ts";
import { storagePart } from "./bastion-storage.ts";
import type { HookBus } from "./completions.ts";
import type { BastionDeps, BastionWindowDeps } from "./start.ts";
import type { ActorDocument } from "./types.ts";

/** The window's header: the character and its bastion at a glance. */
function header(
  character: ActorDocument,
  deps: BastionDeps,
  l: (key: string, data?: Readonly<Record<string, string>>) => string,
): string {
  const state = deps.bastionState?.(character);
  const bastion = (character.system as { bastion?: { name?: unknown } })
    .bastion;
  return headerHtml(
    {
      name: character.name,
      img: character.img ?? null,
      bastionName: typeof bastion?.name === "string" ? bastion.name : "",
    },
    state ? summarize(state) : undefined,
    l,
  );
}

/**
 * The Bastion window with its header and tabs (docs/PLAN.md 8.9): the root of
 * the chunk the window loads from, so none of its tabs is in the entry.
 * It adds the Teleportation Circle's spell picker: dnd5e's Compendium
 * Browser and its Wizard list; the recruit pickers' dialogs; the
 * Staff tab's list of NPCs to add; and the GM's drawing of rooms, with
 * redraws as rooms change on the map.
 */
export function bastionWindows(
  base: ApplicationBase,
  deps: BastionWindowDeps,
): BastionWindows {
  const full: BastionDeps = {
    ...deps,
    browseItem: liveBrowseActor,
    wizardList: liveWizardList,
    formatDate: liveWorldDate,
    // The Staff tab's Add an NPC: the NPCs to list, and its dialog.
    npcs: liveNpcs,
    form: liveForm,
    // The recruit pickers' dialogs, to queue a creature or troops.
    recruitDialogs: {
      browseActor: liveBrowseActor,
      confirm: deps.confirm,
      ask: liveAsk,
    },
    // The GM's drawing of rooms; its mode loads on the first press.
    viewedScene: liveViewedScene,
    drawRooms: drawRoomsLoader(deps),
  };
  const windows = createBastionWindows<BastionDeps>(
    base,
    full,
    [
      overviewPart,
      roomsPart,
      storagePart,
      planPart,
      staffPart,
      ledgerPart,
      historyPart,
      guidePart,
    ],
    header,
  );
  const hooks = (globalThis as unknown as { Hooks?: HookBus }).Hooks;
  watchRooms(hooks, () => {
    windows.refresh();
  });
  return windows;
}
