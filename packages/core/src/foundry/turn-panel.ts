import { MODULE_ID } from "../constants.ts";
import type { Presence, TurnMode } from "../domain/turn-mode.ts";
import { maintainOpen } from "../domain/order-lock.ts";
import { readTurnRecord } from "./flags.ts";
import { askPresence, maintainAndTell } from "./gm-turns.ts";
import { guideLinkHtml } from "./guide-link.ts";
import { liveConfirm } from "./live-env.ts";
import { maintainConfirmed, type Confirm } from "./maintain-ask.ts";
import { escapeHtml } from "./html.ts";
import { takeBackMaintain } from "./order-actions.ts";
import { presenceOf, setWalled, type TurnDeps } from "./turn-engine.ts";
import { isFacility, type ActorDocument } from "./types.ts";
import { isHelm } from "../domain/khorvaire-rooms.ts";
import { travelDestination } from "./khorvaire-card.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * The Overview's "This bastion turn" and "Where is ...?" cards
 * (docs/PLAN.md 8.9): Orders and Maintain each explained in a line,
 * Maintain offered while the turn is undecided; the owner's place in
 * plain words; and, for the GM, out of commission and walls.
 */

export interface PanelState {
  /** The character's id, so two windows' choices stay apart. */
  readonly id: string;
  readonly name: string;
  readonly mode: TurnMode;
  readonly presence: Presence;
  readonly walled: boolean;
  readonly canManage: boolean;
  readonly isGM: boolean;
  /** While away, costs come from the purse only (setting). */
  readonly purseOnly: boolean;
  /** Maintain may still be taken back (PLAN-PLAY-FIXES.md 6). */
  readonly maintainOpen?: boolean;
  /** It has a helm, so no walls (docs/PLAN.md 13, item 347). */
  readonly mobile?: boolean;
  /** Where a running Travel takes it, empty when not known. */
  readonly travel?: string;
}

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.panel`;

export type Place = "home" | "touch" | "cut";

const PLACES: readonly Place[] = ["home", "touch", "cut"];

const PATCH: Readonly<Record<Place, Partial<Presence>>> = {
  home: { away: false, canCommunicate: false },
  touch: { away: true, canCommunicate: true },
  cut: { away: true, canCommunicate: false },
};

/** Where the owner is, from the presence flags. */
export function placeOf(presence: Presence): Place {
  if (!presence.away) return "home";
  return presence.canCommunicate ? "touch" : "cut";
}

/** What redraws after a change: the window the panel is in. */
export interface Redraws {
  render(): unknown;
}

const check = `<i class="fa-solid fa-check" inert></i> `;

function choiceHtml(
  key: "orders" | "maintain",
  state: PanelState,
  l: Localize,
  extra = "",
): string {
  const on = state.mode === key;
  const title = l(`${T}.${key === "orders" ? "orders" : "maintainTitle"}`);
  return `<div class="ib-choice${on ? " ib-on" : ""}" data-ib-choice="${key}"><strong>${on ? check : ""}${escapeHtml(title)}</strong><span class="ib-muted">${escapeHtml(l(`${T}.${key}Hint`))}</span>${extra}</div>`;
}

/** An open Maintain: Open, when it locks, and Give orders instead. */
function openMaintainHtml(state: PanelState, l: Localize): string {
  if (state.mode !== "maintain" || !state.maintainOpen) return "";
  const O = `${MODULE_ID}.orderChange`;
  const back = state.canManage
    ? `<button type="button" class="ib-btn" data-ib-turn="back">${escapeHtml(l(`${O}.maintain.back`))}</button>`
    : "";
  return `<span class="ib-row"><span class="ib-badge ib-st-awaiting"><i class="fa-solid fa-lock-open" inert></i> ${escapeHtml(l(`${O}.badge.open`))}</span></span><span class="ib-muted">${escapeHtml(l(`${O}.maintain.line`))}</span>${back}`;
}

function turnCard(state: PanelState, l: Localize): string {
  const button =
    state.mode === "undecided" && state.canManage
      ? `<button type="button" class="ib-btn" data-ib-turn="maintain"><i class="fa-solid fa-chess-rook" inert></i> ${escapeHtml(l(`${T}.maintain`))}</button>`
      : openMaintainHtml(state, l);
  return [
    `<section class="ib-card immersive-bastions-turn">`,
    `<h3 class="ib-card-title">${escapeHtml(l(`${T}.turnTitle`))} ${guideLinkHtml("turns", l)}</h3>`,
    `<div class="ib-choices">${choiceHtml("orders", state, l)}${choiceHtml("maintain", state, l, button)}</div>`,
    `</section>`,
  ].join("");
}

function placeHint(place: Place, state: PanelState): string {
  return place === "touch" && state.purseOnly ? "touchPurse" : place;
}

function gmToggles(state: PanelState, l: Localize): string {
  if (!state.isGM) return "";
  const box = (attr: string, on: boolean, key: string): string =>
    `<label><input type="checkbox" ${attr}${on ? " checked" : ""}> ${escapeHtml(l(`${T}.${key}`))}</label>`;
  const walls = state.mobile
    ? `<span class="ib-muted">${escapeHtml(l(`${T}.wallsMobile`))}</span>`
    : box("data-ib-walled", state.walled, "walled");
  return `<div class="ib-gm">${box('data-ib-presence="outOfCommission"', state.presence.outOfCommission, "outOfCommission")}${walls}</div>`;
}

/** A running Travel's destination, in a line. */
function travelHtml(state: PanelState, l: Localize): string {
  if (state.travel === undefined) return "";
  const text = state.travel
    ? l(`${T}.travelling`, { destination: state.travel })
    : l(`${T}.travellingSomewhere`);
  return `<p>${escapeHtml(text)}</p>`;
}

function placeCard(state: PanelState, l: Localize): string {
  const at = placeOf(state.presence);
  const disabled = state.canManage ? "" : " disabled";
  const options = PLACES.map(
    (p) =>
      `<label><input type="radio" name="ib-place-${escapeHtml(state.id)}" data-ib-place="${p}"${p === at ? " checked" : ""}${disabled}> ${escapeHtml(l(`${T}.place.${p}`))}</label>`,
  ).join("");
  const where = l(`${T}.where`, { name: state.name });
  return [
    `<section class="ib-card">`,
    `<h3 class="ib-card-title">${escapeHtml(where)}</h3>`,
    `<div class="ib-seg" role="radiogroup" aria-label="${escapeHtml(where)}">${options}</div>`,
    `<p class="ib-muted">${escapeHtml(l(`${T}.placeHint.${placeHint(at, state)}`))}</p>`,
    travelHtml(state, l),
    gmToggles(state, l),
    `</section>`,
  ].join("");
}

/** The two cards, side by side where there is room. */
export function turnPanelHtml(state: PanelState, l: Localize): string {
  return `<div class="ib-two">${turnCard(state, l)}${placeCard(state, l)}</div>`;
}

/** Maintain from the Bastion window, once confirmed when it must be. */
export async function maintainAsked(
  character: ActorDocument,
  deps: Pick<TurnDeps, "askGm" | "port" | "settings">,
  confirm: Confirm = liveConfirm,
): Promise<void> {
  const l = (key: string) => deps.port.localize(key);
  if (await maintainConfirmed(deps.settings().changeOrders, l, confirm))
    await maintainAndTell(character, deps);
}

function wireMaintain(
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
    maintainAsked(character, deps)
      .then(() => app.render())
      .catch(deps.onError);
  });
  const back = panel.querySelector<HTMLButtonElement>("[data-ib-turn='back']");
  back?.addEventListener("click", () => {
    back.disabled = true;
    takeBackMaintain(character, deps)
      .then(() => app.render())
      .catch(deps.onError);
  });
}

export function wirePanel(
  panel: Element,
  app: Redraws,
  character: ActorDocument,
  deps: TurnDeps,
): void {
  wireMaintain(panel, app, character, deps);
  for (const input of panel.querySelectorAll<HTMLInputElement>(
    "[data-ib-place]",
  )) {
    const place = PLACES.find((p) => p === input.dataset.ibPlace);
    if (!place) continue;
    input.addEventListener("change", () => {
      askPresence(character, PATCH[place], deps)
        .then(() => app.render())
        .catch(deps.onError);
    });
  }
  panel
    .querySelector<HTMLInputElement>("[data-ib-presence='outOfCommission']")
    ?.addEventListener("change", (event) => {
      const outOfCommission = (event.currentTarget as HTMLInputElement).checked;
      askPresence(character, { outOfCommission }, deps)
        .then(() => app.render())
        .catch(deps.onError);
    });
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

function travelField(
  character: ActorDocument,
  bastion: ActorDocument,
): Pick<PanelState, "travel"> {
  const travel = travelDestination(character, bastion);
  return travel === undefined ? {} : { travel };
}

export function panelState(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: TurnDeps,
): PanelState {
  return {
    id: character.id,
    name: character.name,
    mode: readTurnRecord(bastion).mode,
    presence: presenceOf(bastion, deps),
    walled: deps.gm.get(bastion.id).walled,
    canManage: deps.canManage(character),
    isGM: deps.isGM(),
    purseOnly: deps.settings().awayPaysFromPurse,
    maintainOpen: maintainOpen(
      readTurnRecord(bastion),
      deps.settings().changeOrders,
    ),
    mobile:
      character.items.find((i) => isFacility(i) && isHelm(roomKind(i))) !==
      undefined,
    ...travelField(character, bastion),
  };
}
