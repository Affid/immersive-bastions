import { MODULE_ID } from "../constants.ts";
import { EMPTY_COINS, type Coins, type Denomination } from "../domain/money.ts";
import { coinLabel, formatCoins } from "./coins-text.ts";
import { wireCoinRow } from "./coin-row.ts";
import { depositBlocked } from "./deposit.ts";
import { DEPOSIT_ACTION } from "./gm-settle.ts";
import { guideLinkHtml } from "./guide-link.ts";
import { escapeHtml } from "./html.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

export interface DepositPanelState {
  readonly purse: Coins;
  readonly held: Coins;
  readonly canManage: boolean;
  /** The owner is away and costs come from the purse only. */
  readonly blocked: boolean;
}

type Localize = (key: string) => string;

const T = `${MODULE_ID}.deposit`;
const DENOMINATIONS: readonly Denomination[] = ["pp", "gp", "ep", "sp", "cp"];

export { formatCoins };

function field(d: Denomination, held: Coins, l: Localize): string {
  const max = String(Math.max(0, Math.floor(held[d])));
  return `<label>${escapeHtml(coinLabel(d, l))} <input type="number" data-ib-deposit="${d}" min="0" max="${max}" step="1" placeholder="0"></label>`;
}

function form(state: DepositPanelState, l: Localize): string {
  if (state.blocked)
    return `<p class="ib-muted">${escapeHtml(l(`${T}.awayNote`))}</p>`;
  return [
    `<p class="ib-muted">${escapeHtml(l(`${T}.hint`))}</p>`,
    `<div class="ib-row"><div class="ib-coins ib-grow">`,
    DENOMINATIONS.map((d) => field(d, state.held, l)).join(""),
    `</div>`,
    `<button type="button" class="ib-btn" data-ib-deposit-submit><i class="fa-solid fa-coins" inert></i> ${escapeHtml(l(`${T}.submit`))}</button>`,
    `</div>`,
  ].join("");
}

/** Opens the Storage tab, where the purse and every storage are. */
function storageButton(l: Localize): string {
  const label = escapeHtml(l(`${MODULE_ID}.bastion.tabs.storage`));
  return `<div class="ib-row"><button type="button" class="ib-btn" data-ib-show-tab="storage"><i class="fa-solid fa-box-open" inert></i> ${label}</button></div>`;
}

/** The purse, the Deposit form and the Storage tab's button, as a card on the Overview. */
export function depositPanelHtml(
  state: DepositPanelState,
  l: Localize,
): string {
  if (!state.canManage) return "";
  return [
    `<section class="ib-card immersive-bastions-purse">`,
    `<h3 class="ib-card-title">${escapeHtml(l(`${T}.purse`))} ${escapeHtml(formatCoins(state.purse, l))} ${guideLinkHtml("money", l)}</h3>`,
    form(state, l),
    storageButton(l),
    `</section>`,
  ].join("");
}

/** Sends the typed counts to `deposit` and reports the outcome. */
export function wireDeposit(
  panel: Element,
  app: { render(): unknown },
  character: ActorDocument,
  deps: TurnDeps,
): void {
  const row = {
    field: "data-ib-deposit",
    submit: "[data-ib-deposit-submit]",
    action: DEPOSIT_ACTION,
    outcome: `${T}.outcome`,
  };
  wireCoinRow(panel, row, app, character, deps);
}

/** The purse and the character's coins, and whether depositing is open. */
export function depositState(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: Pick<TurnDeps, "canManage" | "settings" | "isGM">,
): DepositPanelState {
  return {
    purse: { ...EMPTY_COINS, ...bastion.system.currency },
    held: { ...EMPTY_COINS, ...character.system.currency },
    canManage: deps.canManage(character),
    blocked: depositBlocked(bastion, deps),
  };
}
