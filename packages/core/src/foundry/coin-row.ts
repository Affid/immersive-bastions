import type { Coins, Denomination } from "../domain/money.ts";
import { tellOutcome } from "./chat.ts";
import type { GmAnswer } from "./gm-request.ts";
import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";

/**
 * A row of coins in the look of the character sheet's coin row: dnd5e's
 * `section.currency`, a coin icon over each count (docs/PLAN-PLAY-FIXES.md
 * 7). Shown as counts (the purse) or as fields that a button sends to the
 * GM's client (Deposit, and Take from the purse).
 */

type Localize = (key: string) => string;

const DENOMINATIONS: readonly Denomination[] = ["pp", "gp", "ep", "sp", "cp"];

/** dnd5e's name of a coin: "Gold". */
const coinName = (d: Denomination, l: Localize): string =>
  escapeHtml(l(`DND5E.Currency${d.toUpperCase()}`));

function rowHtml(
  label: string,
  l: Localize,
  field: (d: Denomination, name: string) => string,
): string {
  const cells = DENOMINATIONS.map((d) => {
    const name = coinName(d, l);
    return `<label><i class="currency ${d}" data-tooltip="${name}" inert></i>${field(d, name)}</label>`;
  });
  return `<section class="currency" role="group" aria-label="${escapeHtml(label)}">${cells.join("")}</section>`;
}

/** Each coin's count, read only, as on a locked sheet. */
export function coinsShownHtml(
  coins: Coins,
  label: string,
  l: Localize,
): string {
  return rowHtml(
    label,
    l,
    (d, name) =>
      `<input type="text" value="${String(coins[d])}" readonly aria-label="${name}">`,
  );
}

/** A field per coin, marked with `attr`, at most what there is. */
export function coinFieldsHtml(
  attr: string,
  max: Coins,
  label: string,
  l: Localize,
): string {
  return rowHtml(label, l, (d, name) => {
    const most = String(Math.max(0, Math.floor(max[d])));
    return `<input type="number" ${attr}="${d}" min="0" max="${most}" step="1" placeholder="0" aria-label="${name}">`;
  });
}

export interface CoinRow {
  /** The fields' attribute, whose value is the coin. */
  readonly field: string;
  /** The button that sends them. */
  readonly submit: string;
  readonly action: string;
  /** Where the outcomes' words are. */
  readonly outcome: string;
}

export interface CoinRowDeps {
  readonly port: FoundryPort;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly onError: (error: unknown) => void;
}

interface Field {
  value: string;
  getAttribute(name: string): string | null;
}

/**
 * Sends the typed counts to the GM's client for the character and
 * reports the outcome. The fields are cleared once sent, so a second
 * press can't send them twice.
 */
export function wireCoinRow(
  panel: Element,
  row: CoinRow,
  app: { render(): unknown },
  character: { readonly uuid: string },
  deps: CoinRowDeps,
): void {
  const button = panel.querySelector<HTMLButtonElement>(row.submit);
  button?.addEventListener("click", () => {
    const fields = [
      ...panel.querySelectorAll(`[${row.field}]`),
    ] as unknown as Field[];
    const coins = Object.fromEntries(
      fields.map((f): [string, string] => [
        f.getAttribute(row.field) ?? "",
        f.value,
      ]),
    );
    for (const f of fields) f.value = "";
    button.disabled = true;
    deps
      .askGm(row.action, { characterUuid: character.uuid, coins })
      .then((answer) => {
        tellOutcome(answer, row.outcome, deps.port);
        app.render();
      })
      .catch(deps.onError)
      .finally(() => {
        button.disabled = false;
      });
  });
}
