import { MODULE_ID } from "../constants.ts";
import type { BastionSummary } from "../domain/next-steps.ts";
import { formatCoins } from "./coins-text.ts";
import { escapeHtml } from "./html.ts";

/**
 * The Bastion window's header (docs/PLAN.md 8.9): the character's
 * portrait, the bastion's name, the bastion turn and what waits for
 * payment as badges, and the purse.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface HeaderCharacter {
  readonly name: string;
  readonly img: string | null;
  /** dnd5e's name for the bastion; empty when not given. */
  readonly bastionName: string;
}

const icon = (name: string): string => `<i class="fa-solid ${name}" inert></i>`;

function badgesHtml(summary: BastionSummary, l: Localize): string {
  const mode = l(`${MODULE_ID}.panel.mode.${summary.mode}`);
  const turn = l(`${MODULE_ID}.sheet.turn`, {
    turn: String(summary.turn),
    mode,
  });
  const waiting = summary.counts.awaiting + summary.counts.locked;
  const owed =
    waiting > 0
      ? `<span class="ib-badge ib-st-awaiting">${icon("fa-coins")} ${escapeHtml(l(`${MODULE_ID}.bastion.waiting`, { count: String(waiting) }))}</span>`
      : "";
  return `<div class="ib-row"><span class="ib-badge ib-st-working">${icon("fa-hourglass-half")} ${escapeHtml(turn)}</span>${owed}</div>`;
}

export function headerHtml(
  character: HeaderCharacter,
  summary: BastionSummary | undefined,
  l: Localize,
): string {
  const name =
    character.bastionName ||
    l(`${MODULE_ID}.bastion.actorName`, { name: character.name });
  const avatar = character.img
    ? `<img class="ib-avatar" src="${escapeHtml(character.img)}" alt="">`
    : "";
  const purse = summary
    ? `<div class="ib-purse ib-end"><span class="ib-muted">${escapeHtml(l(`${MODULE_ID}.sheet.purse`))}</span><strong>${escapeHtml(formatCoins(summary.purse, l))}</strong></div>`
    : "";
  return [
    `<header class="ib-head">${avatar}`,
    `<div class="ib-head-main"><h2 class="ib-head-title">${escapeHtml(name)}</h2>`,
    summary ? badgesHtml(summary, l) : "",
    `</div>${purse}</header>`,
  ].join("");
}
