import { MODULE_ID } from "../constants.ts";
import { EMPTY_COINS, type Coins, type Denomination } from "../domain/money.ts";
import { tellOutcome } from "./chat.ts";
import { coinLabel, formatCoins } from "./coins-text.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { depositBlocked } from "./deposit.ts";
import { flag, FLAG } from "./flags.ts";
import { DEPOSIT_ACTION } from "./gm-settle.ts";
import { guideLinkHtml } from "./guide-link.ts";
import { escapeHtml } from "./html.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { ActorDocument, ItemDocument } from "./types.ts";

export interface DepositPanelState {
  readonly purse: Coins;
  readonly held: Coins;
  readonly canManage: boolean;
  /** The owner is away and costs come from the purse only. */
  readonly blocked: boolean;
  /** The bastion has its general storage (made when something first goes in). */
  readonly general: boolean;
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
    `<div class="ib-coins">`,
    DENOMINATIONS.map((d) => field(d, state.held, l)).join(""),
    `<button type="button" class="ib-btn" data-ib-deposit-submit><i class="fa-solid fa-coins" inert></i> ${escapeHtml(l(`${T}.submit`))}</button>`,
    `</div>`,
  ].join("");
}

/**
 * The general storage's button: what belongs to no room (a Treasure, a
 * Magical Discovery, a removed room's goods) waits there.
 */
function generalButton(state: DepositPanelState, l: Localize): string {
  if (!state.general) return "";
  const label = escapeHtml(l(`${MODULE_ID}.bastion.generalStorage`));
  return `<div class="ib-row"><button type="button" class="ib-btn" data-ib-general-storage><i class="fa-solid fa-box-open" inert></i> ${label}</button></div>`;
}

/** The purse, the Deposit form and the general storage, as a card on the Overview. */
export function depositPanelHtml(
  state: DepositPanelState,
  l: Localize,
): string {
  if (!state.canManage) return "";
  return [
    `<section class="ib-card immersive-bastions-purse">`,
    `<h3 class="ib-card-title">${escapeHtml(l(`${T}.purse`))} ${escapeHtml(formatCoins(state.purse, l))} ${guideLinkHtml("money", l)}</h3>`,
    form(state, l),
    generalButton(state, l),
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

/** The bastion's general storage, if anything has gone into it. */
function generalContainer(bastion: ActorDocument): ItemDocument | undefined {
  return bastion.items.find((i) => flag(i, FLAG.general) === true);
}

/** Opens the general storage's sheet, where items can be dragged out. */
export function wireGeneralStorage(
  panel: Element,
  character: ActorDocument,
  deps: TurnDeps,
): void {
  panel
    .querySelector("[data-ib-general-storage]")
    ?.addEventListener("click", () => {
      const bastion = findBastionActor(character, deps.port);
      const container = bastion ? generalContainer(bastion) : undefined;
      (
        container as
          | (ItemDocument & { sheet?: { render(force: boolean): unknown } })
          | undefined
      )?.sheet?.render(true);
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
    general: generalContainer(bastion) !== undefined,
  };
}
