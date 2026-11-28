import { MODULE_ID } from "../constants.ts";
import type { MagicCategory } from "../domain/caps.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import type { CategoryItem } from "./categories.ts";
import { escapeHtml } from "./html.ts";
import { placeRosterButton } from "./roster-button.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

/**
 * dnd5e's Bastion tab: a "Bastion" button that opens the Bastion window,
 * where the turn panel, the purse and the week plan now are, and the Staff
 * button.
 */

type Localize = (key: string) => string;

export type SheetDeps = TurnDeps & {
  /** The crafting limits' item categories, for queued craft orders. */
  readonly categoryOf: (item: CategoryItem) => MagicCategory | undefined;
  /** Opens the character's roster; absent leaves dnd5e's defender list. */
  readonly openRoster?: (characterUuid: string) => unknown;
  /** Opens the character's Bastion window. */
  readonly openBastion?: (characterUuid: string) => unknown;
};

interface SheetApp {
  readonly actor?: ActorDocument;
  render(): unknown;
}

/** The button that opens the Bastion window, where the module's panels were. */
function openButtonHtml(l: Localize): string {
  return `<section class="immersive-bastions-open"><button type="button" data-ib-open-bastion><i class="fa-solid fa-chess-rook" inert></i> ${escapeHtml(l(`${MODULE_ID}.bastion.open`))}</button></section>`;
}

/** Adds the module's controls to the character sheet's Bastion tab. */
export function installSheetControls(hooks: HookBus, deps: SheetDeps): void {
  hooks.on(
    "renderCharacterActorSheet",
    (app: SheetApp, element: HTMLElement) => {
      const character = app.actor;
      const tab = element.querySelector('.tab[data-tab="bastion"]');
      const bastion = character
        ? findBastionActor(character, deps.port)
        : undefined;
      if (!character || !tab || !bastion) return;
      const l = (k: string) => deps.port.localize(k);
      tab.querySelector(".immersive-bastions-open")?.remove();
      const anchor = tab.querySelector("section.name") ?? tab.firstElementChild;
      // Only its owners and the GM can open the window.
      if (deps.canManage(character))
        anchor?.insertAdjacentHTML("afterend", openButtonHtml(l));
      tab
        .querySelector(".immersive-bastions-open [data-ib-open-bastion]")
        ?.addEventListener("click", () => deps.openBastion?.(character.uuid));
      const { openRoster } = deps;
      if (openRoster)
        placeRosterButton(tab, l(`${MODULE_ID}.roster.open`), () => {
          openRoster(character.uuid);
        });
    },
  );
}
