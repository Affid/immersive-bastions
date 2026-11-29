import { MODULE_ID } from "../constants.ts";
import { GIFT_CHARMS, isGiftCharm, type GiftCharm } from "../domain/gifts.ts";
import { escapeHtml } from "./html.ts";
import type { FormDialog } from "./outcome-ask.ts";
import type { FoundryPort } from "./port.ts";
import type { Choosable } from "./research-ask.ts";

/**
 * The owner's dialogs of M6 part 3 (docs/PLAN.md 8.6), in the
 * `outcome-ask` chunk, which reaches no document: the Observatory's charm
 * and who gets it. The GM's client checks the answer again.
 */
export interface GiftQuestion {
  readonly room: string;
  readonly candidates: readonly Choosable[];
  /** The character chosen at first: the owner. */
  readonly ticked: string;
}

export interface GiftPick {
  readonly charm: GiftCharm;
  readonly targetUuid: string;
}

const T = `${MODULE_ID}.rests`;

function charmRadios(port: FoundryPort): string {
  const radios = GIFT_CHARMS.map(
    (charm, i) =>
      `<label class="checkbox"><input type="radio" name="charm" value="${charm}"${i === 0 ? " checked" : ""}> ${escapeHtml(port.localize(`${T}.charm.${charm}.name`))}</label>`,
  ).join("");
  return `<fieldset><legend>${escapeHtml(port.localize(`${T}.gift.which`))}</legend>${radios}</fieldset>`;
}

function targetSelect(question: GiftQuestion, port: FoundryPort): string {
  const options = question.candidates
    .map(
      (c) =>
        `<option value="${escapeHtml(c.uuid)}"${c.uuid === question.ticked ? " selected" : ""}>${escapeHtml(c.name)}</option>`,
    )
    .join("");
  const label = escapeHtml(port.localize(`${T}.gift.who`));
  return `<div class="form-group"><label for="ib-gift-target">${label}</label><div class="form-fields"><select id="ib-gift-target" name="target">${options}</select></div></div>`;
}

/** Asks which charm and who gets it; null when closed or not one offered. */
export async function askGift(
  question: GiftQuestion,
  port: FoundryPort,
  form: FormDialog,
): Promise<GiftPick | null> {
  const values = await form(
    port.localize(`${T}.gift.title`, { room: question.room }),
    `${charmRadios(port)}${targetSelect(question, port)}`,
    port.localize(`${T}.gift.ok`),
  );
  const charm = values?.charm;
  const target = values?.target;
  if (!isGiftCharm(charm)) return null;
  if (!question.candidates.some((c) => c.uuid === target)) return null;
  return { charm, targetUuid: target ?? "" };
}
