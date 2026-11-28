import { MODULE_ID } from "../constants.ts";
import type { MagicCategory } from "../domain/caps.ts";
import { planCosts, roomOf } from "../domain/week-plan.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import type { CategoryItem } from "./categories.ts";
import { escapeHtml } from "./html.ts";
import { planPanelHtml, wirePlan, type PlanPanelState } from "./plan-panel.ts";
import { queueableActivities } from "./queue-order.ts";
import { placeRosterButton } from "./roster-button.ts";
import type { TurnDeps } from "./turn-engine.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";
import { readPlan } from "./week-plan-store.ts";

/**
 * dnd5e's Bastion tab: a "Bastion" button that opens the Bastion window,
 * where the turn panel and the purse now are, the week plan and the Staff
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
      anchor?.insertAdjacentHTML("afterend", openButtonHtml(l));
      tab
        .querySelector(".immersive-bastions-open [data-ib-open-bastion]")
        ?.addEventListener("click", () => deps.openBastion?.(character.uuid));
      addPlan(tab, app, character, deps);
      const { openRoster } = deps;
      if (openRoster)
        placeRosterButton(tab, l(`${MODULE_ID}.roster.open`), () => {
          openRoster(character.uuid);
        });
    },
  );
}

/** The week plan, under dnd5e's facilities: their tiles leave no room. */
function addPlan(
  tab: Element,
  app: SheetApp,
  character: ActorDocument,
  deps: SheetDeps,
): void {
  tab.querySelector(".immersive-bastions-plan")?.remove();
  const html = planPanelHtml(planState(character, deps), (k, d) =>
    deps.port.localize(k, d),
  );
  if (!html) return;
  const contents = tab.querySelector("section.contents");
  if (contents) contents.insertAdjacentHTML("afterend", html);
  else tab.insertAdjacentHTML("beforeend", html);
  const section = tab.querySelector(".immersive-bastions-plan");
  if (section) wirePlan(section, app, character, deps);
}

function planState(character: ActorDocument, deps: SheetDeps): PlanPanelState {
  const { plan, dropped } = readPlan(character);
  const rooms = (character.items.filter(isFacility) as FacilityItem[]).flatMap(
    (facility) => {
      const orders = queueableActivities(facility);
      if (orders.length === 0) return [];
      const room = roomOf(plan, facility.id);
      return [{ id: facility.id, name: facility.name, orders, room }];
    },
  );
  return {
    rooms,
    costs: planCosts(
      plan,
      rooms.map((r) => r.id),
    ),
    dropped,
    canManage: deps.canManage(character),
  };
}
