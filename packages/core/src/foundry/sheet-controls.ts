import { MODULE_ID } from "../constants.ts";
import { tellOutcome } from "./chat.ts";
import type { HookBus } from "./completions.ts";
import { REFRESH_HOOKS } from "./console.ts";
import { SETTLE_ACTION } from "./gm-settle.ts";
import { maintainAndTell } from "./gm-turns.ts";
import { lazyUse } from "./lazy-load.ts";
import { liveConfirm } from "./live-env.ts";
import type { SheetBastionChunk, SheetBastionDeps } from "./sheet-bastion.ts";
import type { SheetView } from "./sheet-bastion-view.ts";
import { readSheetInput } from "./sheet-model.ts";
import { REFRESH_MS, throttle } from "./throttle.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

/**
 * dnd5e's Bastion tab with its middle replaced (docs/PLAN.md 8.9): for
 * the character's owners and the GM, dnd5e's defender list and facility
 * lists are hidden and the module's overview, from a small chunk, is
 * drawn between dnd5e's bastion name and description. Others see dnd5e's
 * tab as it is.
 */

export type SheetDeps = TurnDeps & {
  /** Opens the character's Bastion window, on a tab and at a facility. */
  readonly openBastion?: (
    characterUuid: string,
    tab?: string,
    facilityId?: string,
  ) => unknown;
  /** Loads the view from its chunk; without it the tab stays dnd5e's. */
  readonly load?: () => Promise<SheetBastionChunk>;
  /** A chunk that failed to load, reported to the user. */
  readonly failed?: (error: unknown) => void;
};

interface SheetApp {
  readonly actor?: ActorDocument;
  readonly isEditable?: boolean;
}

interface NodeLike {
  hidden?: boolean;
  readonly isConnected?: boolean;
  remove?(): void;
  insertAdjacentHTML?(where: InsertPosition, html: string): void;
}

interface TabLike {
  querySelector(selector: string): unknown;
}

interface Drawn {
  readonly section: NodeLike;
  readonly character: ActorDocument;
  readonly view: SheetView;
  readonly app: SheetApp;
}

const SECTION = "immersive-bastions-sheet";

/** What the chunk is handed: the requests, so it imports none of them. */
function chunkDeps(deps: SheetDeps): SheetBastionDeps {
  return {
    localize: (key, data) => deps.port.localize(key, data),
    onError: deps.onError,
    openBastion: (uuid, tab, facilityId) =>
      deps.openBastion?.(uuid, tab, facilityId),
    pay: async (character, entryId) => {
      const answer = await deps.askGm(SETTLE_ACTION, {
        characterUuid: character.uuid,
        entryId,
        how: "pay",
      });
      tellOutcome(answer, `${MODULE_ID}.cards.outcome`, deps.port);
    },
    maintain: (character) => maintainAndTell(character, deps),
    changeOrders: () => deps.settings().changeOrders,
    confirm: liveConfirm,
  };
}

/** Hides dnd5e's middle and puts the module's empty section in place. */
function placeSection(tab: TabLike): NodeLike | undefined {
  (tab.querySelector(`.${SECTION}`) as NodeLike | null)?.remove?.();
  const roster = tab.querySelector("section.roster") as NodeLike | null;
  if (roster) roster.hidden = true;
  const contents = tab.querySelector("section.contents") as NodeLike | null;
  if (!contents?.insertAdjacentHTML) return undefined;
  contents.hidden = true;
  contents.insertAdjacentHTML(
    "afterend",
    `<section class="${SECTION}"></section>`,
  );
  return (tab.querySelector(`.${SECTION}`) as NodeLike | null) ?? undefined;
}

export function installSheetControls(hooks: HookBus, deps: SheetDeps): void {
  const { load } = deps;
  if (!load) return;
  // A chunk that fails to load is reported once; a draw that fails, each time.
  const use = lazyUse(load, deps.failed ?? deps.onError, deps.onError);
  const handed = chunkDeps(deps);
  const drawn = new Set<Drawn>();
  const paint = (d: Drawn): void => {
    use((view) => {
      if (d.section.isConnected === false) return;
      const input = readSheetInput(d.character, d.view, deps);
      view.draw(d.section as never, d.character, input, handed);
    });
  };
  const refresh = throttle(() => {
    for (const d of drawn) {
      if (d.section.isConnected === false) drawn.delete(d);
      else paint(d);
    }
  }, REFRESH_MS);
  for (const hook of REFRESH_HOOKS)
    hooks.on(hook, () => {
      if (drawn.size > 0) refresh();
    });
  hooks.on("renderCharacterActorSheet", (app: SheetApp, element: TabLike) => {
    const character = app.actor;
    const tab = element.querySelector(
      '.tab[data-tab="bastion"]',
    ) as TabLike | null;
    if (!character || !tab || !deps.canManage(character)) return;
    const section = placeSection(tab);
    if (!section) return;
    for (const d of drawn) if (d.app === app) drawn.delete(d);
    const d: Drawn = {
      section,
      character,
      view: { editable: app.isEditable !== false },
      app,
    };
    drawn.add(d);
    paint(d);
  });
}
