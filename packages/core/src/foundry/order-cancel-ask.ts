import { DIALOG_WIDTH, MODULE_ID } from "../constants.ts";
import {
  COPPER_PER_GP,
  refundByDefault,
  refundSplit,
} from "../domain/order-cancel.ts";
import { escapeHtml, goldText } from "./html.ts";
import type { OrderLine } from "./order-open.ts";

/**
 * "Cancel the order?" (docs/PLAN-PLAY-FIXES.md 6), from the Bastion
 * window and the Turn Console: what the order is and how far it got,
 * then where a paid order's gold goes back, or, for a GM, a tick to
 * refund it, on until the order made progress.
 */
export interface CancelQuestion {
  readonly line: OrderLine;
  readonly isGM: boolean;
  /** The character, whose coins get their share back. */
  readonly owner: string;
}

/** Cancel, with a GM's refund choice; null for none. */
export interface CancelAnswer {
  readonly refund: boolean | null;
}

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

/** Foundry's DialogV2.wait. */
export type DialogWait = (options: object) => Promise<unknown>;

interface ButtonLike {
  readonly form?: {
    querySelector(selector: string): { readonly checked?: boolean } | null;
  } | null;
}

const T = `${MODULE_ID}.orderChange`;

const gp = (copper: number): string => goldText(copper / COPPER_PER_GP);

function whatText(line: OrderLine, l: Localize): string {
  const order = l(`DND5E.FACILITY.Orders.${line.order}.present`);
  const what = line.item ? `${order}: ${line.item}.` : `${order}.`;
  const done =
    line.done > 0
      ? l(`${T}.ask.progress`, {
          done: String(line.done),
          max: String(line.max),
        })
      : l(`${T}.ask.fresh`);
  return `${what} ${done}`;
}

function moneyHtml(q: CancelQuestion, l: Localize): string {
  const { entry } = q.line;
  if (entry?.status !== "paid") return "";
  const gold = goldText(entry.amountGp);
  if (q.isGM) {
    const on = refundByDefault(q.line.done) ? " checked" : "";
    return `<label class="checkbox"><input type="checkbox" name="refund"${on}> ${escapeHtml(l(`${T}.ask.refund`, { gold }))}</label><p class="hint">${escapeHtml(l(`${T}.ask.refundHint`))}</p>`;
  }
  const split = refundSplit(entry);
  const key =
    split.character === 0
      ? "backPurse"
      : split.purse === 0
        ? "backOwner"
        : "back";
  const data = {
    gold,
    mine: gp(split.character),
    purse: gp(split.purse),
    name: q.owner,
  };
  return `<p>${escapeHtml(l(`${T}.ask.${key}`, data))}</p>`;
}

export function cancelHtml(q: CancelQuestion, l: Localize): string {
  return `<p>${escapeHtml(whatText(q.line, l))}</p>${moneyHtml(q, l)}`;
}

/** Foundry's dialog, when there is one. */
export function liveWait(): DialogWait | undefined {
  const dialog = (
    globalThis as {
      foundry?: {
        applications?: { api?: { DialogV2?: { wait: DialogWait } } };
      };
    }
  ).foundry?.applications?.api?.DialogV2;
  return dialog ? (options) => dialog.wait(options) : undefined;
}

const isAnswer = (value: unknown): value is CancelAnswer =>
  typeof value === "object" && value !== null && "refund" in value;

/** The owner's or GM's answer: cancel, or null to keep the order. */
export async function askCancel(
  q: CancelQuestion,
  l: Localize,
  wait: DialogWait | undefined = liveWait(),
): Promise<CancelAnswer | null> {
  if (!wait) return null;
  const answer = await wait({
    window: { title: l(`${T}.ask.title`, { room: q.line.room }) },
    position: { width: DIALOG_WIDTH },
    content: cancelHtml(q, l),
    rejectClose: false,
    modal: true,
    buttons: [
      { action: "keep", label: l(`${T}.ask.keep`) },
      {
        action: "cancel",
        label: l(`${T}.cancel`),
        default: true,
        callback: (_event: unknown, button: ButtonLike): CancelAnswer => {
          const box = button.form?.querySelector('input[name="refund"]');
          return { refund: box ? box.checked === true : null };
        },
      },
    ],
  });
  return isAnswer(answer) ? answer : null;
}
