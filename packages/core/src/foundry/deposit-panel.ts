import { MODULE_ID } from "../constants.ts";
import { EMPTY_COINS, type Coins, type Denomination } from "../domain/money.ts";
import { tellOutcome } from "./chat.ts";
import { depositBlocked } from "./deposit.ts";
import { DEPOSIT_ACTION } from "./gm-settle.ts";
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

// The module has no stylesheet: one row of small fields, wrapping on narrow sheets.
const ROW_STYLE =
  "display: flex; flex-wrap: wrap; align-items: center; gap: 0.5em";
const LABEL_STYLE = "display: flex; align-items: center; gap: 0.25em";

const coinLabel = (d: Denomination, l: Localize): string =>
  l(`${MODULE_ID}.coins.${d}`);

/** "1 pp, 30 gp": the coins there are, largest first; "0 gp" for none. */
export function formatCoins(coins: Coins, l: Localize): string {
  const parts = DENOMINATIONS.filter((d) => coins[d] > 0).map(
    (d) => `${String(coins[d])} ${coinLabel(d, l)}`,
  );
  return parts.length > 0 ? parts.join(", ") : `0 ${coinLabel("gp", l)}`;
}

function field(d: Denomination, held: Coins, l: Localize): string {
  const max = String(Math.max(0, Math.floor(held[d])));
  return `<label style="${LABEL_STYLE}">${escapeHtml(coinLabel(d, l))} <input type="number" data-ib-deposit="${d}" min="0" max="${max}" step="1" placeholder="0" style="width: 4.5em"></label>`;
}

function form(state: DepositPanelState, l: Localize): string {
  if (state.blocked)
    return `<p class="hint">${escapeHtml(l(`${T}.awayNote`))}</p>`;
  return [
    `<div class="deposit" style="${ROW_STYLE}">`,
    DENOMINATIONS.map((d) => field(d, state.held, l)).join(""),
    `<button type="button" data-ib-deposit-submit><i class="fa-solid fa-coins" inert></i> ${escapeHtml(l(`${T}.submit`))}</button>`,
    `</div>`,
  ].join("");
}

/** The purse and the Deposit form, added to the turn panel. */
export function depositPanelHtml(
  state: DepositPanelState,
  l: Localize,
): string {
  if (!state.canManage) return "";
  return [
    `<div class="immersive-bastions-purse">`,
    `<p><strong>${escapeHtml(l(`${T}.purse`))}</strong> ${escapeHtml(formatCoins(state.purse, l))}</p>`,
    form(state, l),
    `</div>`,
  ].join("");
}

/** Sends the typed counts to `deposit` and reports the outcome. */
export function wireDeposit(
  panel: Element,
  app: { render(): unknown },
  character: ActorDocument,
  deps: TurnDeps,
): void {
  const button = panel.querySelector<HTMLButtonElement>(
    "[data-ib-deposit-submit]",
  );
  button?.addEventListener("click", () => {
    const inputs =
      panel.querySelectorAll<HTMLInputElement>("[data-ib-deposit]");
    const request = Object.fromEntries(
      [...inputs].map((input): [string, string] => [
        input.dataset.ibDeposit ?? "",
        input.value,
      ]),
    );
    button.disabled = true;
    deps
      .askGm(DEPOSIT_ACTION, { characterUuid: character.uuid, coins: request })
      .then((answer) => {
        tellOutcome(answer, `${T}.outcome`, deps.port);
        app.render();
      })
      .catch((error: unknown) => {
        button.disabled = false;
        deps.onError(error);
      });
  });
}

/** The purse and the character's coins, and whether depositing is open. */
export function depositState(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: TurnDeps,
): DepositPanelState {
  return {
    purse: { ...EMPTY_COINS, ...bastion.system.currency },
    held: { ...EMPTY_COINS, ...character.system.currency },
    canManage: deps.canManage(character),
    blocked: depositBlocked(bastion, deps),
  };
}
