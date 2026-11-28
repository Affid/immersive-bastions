import { MODULE_ID } from "../constants.ts";
import type { Presence, TurnMode } from "../domain/turn-mode.ts";
import { readTurnRecord } from "./flags.ts";
import { askMaintain, askPresence } from "./gm-turns.ts";
import { isTransportRefusal, refusalText } from "./gm-refusal.ts";
import { escapeHtml } from "./html.ts";
import { presenceOf, setWalled, type TurnDeps } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The turn panel: this turn's mode, "Maintain this turn", the owner's
 * presence and, for the GM, out of commission and walls
 * (docs/PLAN.md 8.1). Shown on the Bastion window's Overview tab.
 */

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

/** What redraws after a change: the window the panel is in. */
export interface Redraws {
  render(): unknown;
}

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

/** The turn panel's HTML. */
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

export function wirePanel(
  panel: Element,
  app: Redraws,
  character: ActorDocument,
  deps: TurnDeps,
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

export function panelState(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: TurnDeps,
): PanelState {
  return {
    mode: readTurnRecord(bastion).mode,
    presence: presenceOf(bastion, deps),
    walled: deps.gm.get(bastion.id).walled,
    canManage: deps.canManage(character),
    isGM: deps.isGM(),
  };
}
