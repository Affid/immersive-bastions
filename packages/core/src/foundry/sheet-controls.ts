import { MODULE_ID } from "../constants.ts";
import { EMPTY_COINS } from "../domain/money.ts";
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
import { escapeHtml } from "./html.ts";
import {
  maintain,
  presenceOf,
  setPresence,
  setWalled,
  type TurnDeps,
} from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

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

export type SheetDeps = TurnDeps;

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
    maintain(character, deps)
      .then((outcome) => {
        deps.port.notify(
          "info",
          deps.port.localize(`${MODULE_ID}.turns.maintain.${outcome}`),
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
      setPresence(character, { [key]: input.checked }, deps)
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
    },
  );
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
