import { MODULE_ID } from "../constants.ts";
import type { LedgerEntry } from "../domain/ledger.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { notReadyHtml } from "./bastion-not-ready.ts";
import type { TabPart } from "./bastion-window.ts";
import { tellOutcome } from "./chat.ts";
import { readLedger } from "./flags.ts";
import { SETTLE_ACTION, type SettleHow } from "./gm-settle.ts";
import { guideLinkHtml } from "./guide-link.ts";
import { escapeHtml, goldText } from "./html.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The Bastion window's Ledger tab (docs/PLAN.md 8.9): open
 * entries first, with Pay and Forfeit for owners and the GM and Waive and
 * Disband for the GM, then the last 50 settled entries, newest first.
 * Every button is a request to the GM's client, which checks it again.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface LedgerRow {
  readonly entry: LedgerEntry;
  /** The room's name; empty when the entry has none. */
  readonly room: string;
}

export interface LedgerAccess {
  readonly canManage: boolean;
  readonly isGM: boolean;
}

const T = `${MODULE_ID}.bastion.ledger`;
const SETTLED_SHOWN = 50;
const HOWS: readonly SettleHow[] = ["pay", "forfeit", "waive", "disband"];

const isOpen = (e: LedgerEntry): boolean =>
  e.status === "awaiting" || e.status === "locked";

/** What the entry offers this user. */
function hows(entry: LedgerEntry, access: LedgerAccess): readonly SettleHow[] {
  if (!isOpen(entry) || !access.canManage) return [];
  return HOWS.filter((how) => {
    if (how === "pay") return true;
    if (how === "forfeit") return entry.status === "locked";
    if (how === "waive") return access.isGM;
    return access.isGM && entry.source === "upkeep";
  });
}

function whatText(entry: LedgerEntry, l: Localize): string {
  return entry.order
    ? l(`DND5E.FACILITY.Orders.${entry.order}.inf`)
    : l(`${T}.source.${entry.source}`);
}

function rowHtml(row: LedgerRow, access: LedgerAccess, l: Localize): string {
  const { entry } = row;
  const id = escapeHtml(entry.id);
  const buttons = hows(entry, access)
    .map((how) => {
      const text = l(`${MODULE_ID}.cards.buttons.${how}`, {
        gold: goldText(entry.amountGp),
      });
      const label = l(`${T}.buttonFor`, {
        action: text,
        room: row.room || whatText(entry, l),
      });
      const cls = how === "pay" ? "ib-btn ib-primary" : "ib-btn";
      return `<button type="button" class="${cls}" data-ib-ledger-how="${how}" data-ib-ledger-entry="${id}" aria-label="${escapeHtml(label)}">${escapeHtml(text)}</button>`;
    })
    .join("");
  const cells = [row.room, whatText(entry, l), goldText(entry.amountGp)].map(
    (text) => `<td>${escapeHtml(text)}</td>`,
  );
  const status = `<td><span class="ib-badge ib-ledger-${entry.status}">${escapeHtml(l(`${T}.status.${entry.status}`))}</span></td>`;
  return `<tr data-ib-ledger-row="${id}">${cells.join("")}${status}<td><div class="ib-row">${buttons}</div></td></tr>`;
}

export function ledgerHtml(
  rows: readonly LedgerRow[],
  access: LedgerAccess,
  l: Localize,
): string {
  if (rows.length === 0)
    return `<p class="ib-muted">${escapeHtml(l(`${T}.none`))}</p>`;
  const heads = ["room", "what", "gold", "status", "actions"]
    .map((c) => `<th scope="col">${escapeHtml(l(`${T}.columns.${c}`))}</th>`)
    .join("");
  return [
    `<div class="ib-scroll"><table class="ib-table"><caption>${escapeHtml(l(`${T}.caption`))} ${guideLinkHtml("money", l)}</caption>`,
    `<thead><tr>${heads}</tr></thead><tbody>`,
    ...rows.map((r) => rowHtml(r, access, l)),
    `</tbody></table></div>`,
  ].join("");
}

/** Open entries, then the latest settled ones, each newest first. */
function readRows(
  character: ActorDocument,
  bastion: ActorDocument,
): readonly LedgerRow[] {
  const entries = Object.values(readLedger(bastion));
  const newest = (a: LedgerEntry, b: LedgerEntry): number =>
    b.createdAt - a.createdAt;
  const shown = [
    ...entries.filter(isOpen).sort(newest),
    ...entries
      .filter((e) => !isOpen(e))
      .sort(newest)
      .slice(0, SETTLED_SHOWN),
  ];
  return shown.map((entry) => ({
    entry,
    room: character.items.get(entry.facilityId)?.name ?? "",
  }));
}

function settle(
  button: { dataset: DOMStringMap; disabled: boolean },
  character: ActorDocument,
  app: { render(): unknown },
  deps: TurnDeps,
): void {
  const how = HOWS.find((h) => h === button.dataset.ibLedgerHow);
  const entryId = button.dataset.ibLedgerEntry;
  if (!how || !entryId) return;
  button.disabled = true;
  deps
    .askGm(SETTLE_ACTION, { characterUuid: character.uuid, entryId, how })
    .then((answer) => {
      tellOutcome(answer, `${MODULE_ID}.cards.outcome`, deps.port);
      return app.render();
    })
    .catch((error: unknown) => {
      button.disabled = false;
      deps.onError(error);
    });
}

export const ledgerPart: TabPart<TurnDeps> = {
  tab: "ledger",
  html: (character, deps, l) => {
    const bastion = findBastionActor(character, deps.port);
    if (!bastion) return notReadyHtml(character, l);
    return ledgerHtml(
      readRows(character, bastion),
      { canManage: deps.canManage(character), isGM: deps.isGM() },
      l,
    );
  },
  wire: (panel, app, character, deps) => {
    panel.addEventListener("click", (event) => {
      const button = (
        event.target as Element | null
      )?.closest<HTMLButtonElement>("button[data-ib-ledger-how]");
      if (button) settle(button, character, app, deps);
    });
  },
};
