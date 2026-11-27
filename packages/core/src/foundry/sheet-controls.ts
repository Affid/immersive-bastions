import { MODULE_ID } from "../constants.ts";
import type { Presence, TurnMode } from "../domain/turn-mode.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import { readPresence, readTurnRecord } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import { maintain, setPresence, type TurnDeps } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

export interface PanelState {
  readonly mode: TurnMode;
  readonly presence: Presence;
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
    `<div class="presence">${PRESENCE_KEYS.map((k) => toggle(k, state, l)).join("")}</div>`,
    `</section>`,
  ].join("");
}

export interface SheetDeps extends TurnDeps {
  readonly isGM: () => boolean;
  readonly canManage: (character: ActorDocument) => boolean;
}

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
  panel
    .querySelector("[data-ib-turn='maintain']")
    ?.addEventListener("click", () => {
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
    input.addEventListener("change", () => {
      const bastion = findBastionActor(character, deps.port);
      if (!bastion) return;
      const key = input.dataset.ibPresence as (typeof PRESENCE_KEYS)[number];
      setPresence(
        character,
        { ...readPresence(bastion), [key]: input.checked },
        deps.port,
      )
        .then(() => app.render())
        .catch(deps.onError);
    });
  }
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
      const state: PanelState = {
        mode: readTurnRecord(bastion).mode,
        presence: readPresence(bastion),
        canManage: deps.canManage(character),
        isGM: deps.isGM(),
      };
      tab.querySelector(".immersive-bastions-turn")?.remove();
      const anchor = tab.querySelector("section.name") ?? tab.firstElementChild;
      anchor?.insertAdjacentHTML(
        "afterend",
        turnPanelHtml(state, (k) => deps.port.localize(k)),
      );
      const panel = tab.querySelector(".immersive-bastions-turn");
      if (panel) wirePanel(panel, app, character, deps);
    },
  );
}
