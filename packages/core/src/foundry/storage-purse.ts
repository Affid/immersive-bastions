import { MODULE_ID } from "../constants.ts";
import {
  coinFieldsHtml,
  coinsShownHtml,
  wireCoinRow,
  type CoinRowDeps,
} from "./coin-row.ts";
import type { DepositPanelState } from "./deposit-panel.ts";
import { DEPOSIT_ACTION } from "./gm-settle.ts";
import { guideLinkHtml } from "./guide-link.ts";
import { escapeHtml } from "./html.ts";
import { TAKE_COINS_ACTION } from "./take-coins-wiring.ts";

/**
 * The Storage tab's purse, working in place (docs/PLAN-PLAY-FIXES.md 7):
 * its coins as the character sheet shows coins, a Deposit row through the
 * existing deposit request and a Take row through `takeCoins`; while the
 * owner is away, a line instead of the rows, as on the Overview.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const S = `${MODULE_ID}.storage`;

function rowHtml(
  label: string,
  fields: string,
  submit: string,
  icon: string,
  word: string,
): string {
  return [
    `<p class="ib-muted">${escapeHtml(label)}</p>`,
    `<div class="ib-row">${fields}<button type="button" class="ib-btn" ${submit}><i class="fa-solid ${icon}" inert></i> ${escapeHtml(word)}</button></div>`,
  ].join("");
}

function rowsHtml(state: DepositPanelState, name: string, l: Localize) {
  if (state.blocked)
    return `<p class="ib-muted">${escapeHtml(l(`${S}.awayCoins`))}</p>`;
  const from = l(`${S}.depositFrom`, { name });
  const to = l(`${S}.takeTo`, { name });
  return [
    rowHtml(
      from,
      coinFieldsHtml("data-ib-coins-in", state.held, from, l),
      "data-ib-coins-deposit",
      "fa-coins",
      l(`${MODULE_ID}.deposit.submit`),
    ),
    rowHtml(
      to,
      coinFieldsHtml("data-ib-coins-out", state.purse, to, l),
      "data-ib-coins-take",
      "fa-hand-holding-dollar",
      l(`${S}.take`),
    ),
  ].join("");
}

/** The purse card, first on the tab, for the owners and the GM. */
export function purseCardHtml(
  state: DepositPanelState,
  name: string,
  l: Localize,
): string {
  if (!state.canManage) return "";
  const title = l(`${S}.purse`);
  return [
    `<section class="ib-card">`,
    `<h3 class="ib-card-title">${escapeHtml(title)} ${guideLinkHtml("storage", l)}</h3>`,
    coinsShownHtml(state.purse, title, l),
    rowsHtml(state, name, l),
    `</section>`,
  ].join("");
}

/** Wires the Deposit and Take rows. */
export function wirePurse(
  panel: Element,
  app: { render(): unknown },
  character: { readonly uuid: string },
  deps: CoinRowDeps,
): void {
  wireCoinRow(
    panel,
    {
      field: "data-ib-coins-in",
      submit: "[data-ib-coins-deposit]",
      action: DEPOSIT_ACTION,
      outcome: `${MODULE_ID}.deposit.outcome`,
    },
    app,
    character,
    deps,
  );
  wireCoinRow(
    panel,
    {
      field: "data-ib-coins-out",
      submit: "[data-ib-coins-take]",
      action: TAKE_COINS_ACTION,
      outcome: `${S}.coins`,
    },
    app,
    character,
    deps,
  );
}
