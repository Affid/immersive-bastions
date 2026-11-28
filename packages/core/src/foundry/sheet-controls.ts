import { MODULE_ID } from "../constants.ts";
import type { MagicCategory } from "../domain/caps.ts";
import { EMPTY_COINS } from "../domain/money.ts";
import { planCosts, roomOf } from "../domain/week-plan.ts";
import type { Presence, TurnMode } from "../domain/turn-mode.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { depositBlocked } from "./deposit.ts";
import {
  depositPanelHtml,
  wireDeposit,
  type DepositPanelState,
} from "./deposit-panel.ts";
import type { HookBus } from "./completions.ts";
import { readTurnRecord } from "./flags.ts";
import type { CategoryItem } from "./categories.ts";
import { escapeHtml } from "./html.ts";
import { planPanelHtml, wirePlan, type PlanPanelState } from "./plan-panel.ts";
import { queueableActivities } from "./queue-order.ts";
import { placeRosterButton } from "./roster-button.ts";
import { presenceOf, setWalled, type TurnDeps } from "./turn-engine.ts";
import { askMaintain, askPresence } from "./gm-turns.ts";
import { isTransportRefusal, refusalText } from "./gm-refusal.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";
import { readPlan } from "./week-plan-store.ts";

export interface PanelState {
  readonly mode: TurnMode;
  readonly presence: Presence;
  readonly walled: boolean;
  readonly canManage: boolean;
  readonly isGM: boolean;
}

type Localize = (key: string) => string;

const T = `${MODULE_ID}.panel`;
const PRESENCE_KEYS = ["away", "canCommunicate", "outOfCommission"] as const;

function toggle(
  key: (typeof PRESENCE_KEYS)[number],
  state: PanelState,
  l: Localize,
): string {
  const checked = state.presence[key] ? " checked" : "";
  const locked = key === "outOfCommission" ? !state.isGM : !state.canManage;
  const disabled = locked ? " disabled" : "";
  return `<label><input type="checkbox" data-ib-presence="${key}"${checked}${disabled}> ${escapeHtml(l(`${T}.${key}`))}</label>`;
}

function walledToggle(state: PanelState, l: Localize): string {
  if (!state.isGM) return "";
  const checked = state.walled ? " checked" : "";
  return `<label><input type="checkbox" data-ib-walled${checked}> ${escapeHtml(l(`${T}.walled`))}</label>`;
}

/** The turn panel added to dnd5e's Bastion tab. */
export function turnPanelHtml(state: PanelState, l: Localize): string {
  const button =
    state.mode === "undecided" && state.canManage
      ? `<button type="button" data-ib-turn="maintain"><i class="fa-solid fa-chess-rook" inert></i> ${escapeHtml(l(`${T}.maintain`))}</button>`
      : "";
  return [
    `<section class="immersive-bastions-turn">`,
    `<p><strong>${escapeHtml(l(`${T}.thisTurn`))}</strong> ${escapeHtml(l(`${T}.mode.${state.mode}`))}</p>`,
    button,
    `<div class="presence">${PRESENCE_KEYS.map((k) => toggle(k, state, l)).join("")}${walledToggle(state, l)}</div>`,
    `</section>`,
  ].join("");
}

export type SheetDeps = TurnDeps & {
  /** The crafting limits' item categories, for queued craft orders. */
  readonly categoryOf: (item: CategoryItem) => MagicCategory | undefined;
  /** Opens the character's roster; absent leaves dnd5e's defender list. */
  readonly openRoster?: (characterUuid: string) => unknown;
};

interface SheetApp {
  readonly actor?: ActorDocument;
  render(): unknown;
}

function wirePanel(
  panel: Element,
  app: SheetApp,
  character: ActorDocument,
  deps: SheetDeps,
): void {
  const button = panel.querySelector<HTMLButtonElement>(
    "[data-ib-turn='maintain']",
  );
  button?.addEventListener("click", () => {
    button.disabled = true;
    askMaintain(character, deps)
      .then((outcome) => {
        deps.port.notify(
          "info",
          isTransportRefusal(outcome)
            ? refusalText(outcome, deps.port)
            : deps.port.localize(`${MODULE_ID}.turns.maintain.${outcome}`),
        );
        app.render();
      })
      .catch(deps.onError);
  });
  for (const input of panel.querySelectorAll<HTMLInputElement>(
    "[data-ib-presence]",
  )) {
    const key = PRESENCE_KEYS.find((k) => k === input.dataset.ibPresence);
    if (!key) continue;
    input.addEventListener("change", () => {
      askPresence(character, { [key]: input.checked }, deps)
        .then(() => app.render())
        .catch(deps.onError);
    });
  }
  panel
    .querySelector<HTMLInputElement>("[data-ib-walled]")
    ?.addEventListener("change", (event) => {
      setWalled(
        character,
        (event.currentTarget as HTMLInputElement).checked,
        deps,
      )
        .then(() => app.render())
        .catch(deps.onError);
    });
}

/** Adds the turn panel to the character sheet's Bastion tab. */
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
      tab.querySelector(".immersive-bastions-turn")?.remove();
      const anchor = tab.querySelector("section.name") ?? tab.firstElementChild;
      anchor?.insertAdjacentHTML(
        "afterend",
        turnPanelHtml(panelState(character, bastion, deps), l),
      );
      const panel = tab.querySelector(".immersive-bastions-turn");
      if (!panel) return;
      wirePanel(panel, app, character, deps);
      panel.insertAdjacentHTML(
        "beforeend",
        depositPanelHtml(depositState(character, bastion, deps), l),
      );
      wireDeposit(panel, app, character, deps);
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

function panelState(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: SheetDeps,
): PanelState {
  return {
    mode: readTurnRecord(bastion).mode,
    presence: presenceOf(bastion, deps),
    walled: deps.gm.get(bastion.id).walled,
    canManage: deps.canManage(character),
    isGM: deps.isGM(),
  };
}

function depositState(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: SheetDeps,
): DepositPanelState {
  return {
    purse: { ...EMPTY_COINS, ...bastion.system.currency },
    held: { ...EMPTY_COINS, ...character.system.currency },
    canManage: deps.canManage(character),
    blocked: depositBlocked(bastion, deps),
  };
}
