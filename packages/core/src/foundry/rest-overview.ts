import { MODULE_ID } from "../constants.ts";
import { isExpired, readRestItemFlag } from "../domain/rest-item-flag.ts";
import {
  FACILITY_CHARMS,
  hasRestBenefit,
  THEATER,
} from "../domain/rest-rooms.ts";
import { SECONDS_PER_DAY } from "../domain/time.ts";
import { onPress } from "./busy.ts";
import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import { chooseRest, type RestChooseDeps } from "./rest-choose.ts";
import { FLAG } from "./flags.ts";
import { waitingRestChoices } from "./rest-read.ts";
import { itemsOf, type ActorDocument } from "./types.ts";

/**
 * Rests on the Bastion window (docs/PLAN.md 8.6, M6 part 3): the
 * Observatory's and Theater's choices waiting for the owner, with their
 * buttons, and the charms and Theater dice the character holds, on the
 * Overview; what each room gives on rests, on its card.
 */
type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.rests`;

function heldLines(character: ActorDocument, now: number, l: Localize) {
  return itemsOf(character).flatMap((item) => {
    const flag = readRestItemFlag(item.getFlag(MODULE_ID, FLAG.restItem));
    if (!flag || isExpired(flag, now)) return [];
    if (flag.kind !== "charm") return [item.name];
    if (flag.expiresAt === null)
      return [l(`${T}.panel.charmUntilUsed`, { name: item.name })];
    const days = Math.max(
      0,
      Math.ceil((flag.expiresAt - now) / SECONDS_PER_DAY),
    );
    return [l(`${T}.panel.charmDays`, { name: item.name, days: String(days) })];
  });
}

export function restPanelHtml(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: {
    readonly port: Pick<FoundryPort, "worldTime">;
    readonly isGM: () => boolean;
    readonly canManage: (character: ActorDocument) => boolean;
  },
  l: Localize,
): string {
  const answers = deps.isGM() || deps.canManage(character);
  const waiting = waitingRestChoices(bastion).map(({ kind, choice }) => {
    const text = escapeHtml(l(`${T}.panel.${kind}`, { room: choice.room }));
    const button = answers
      ? ` <button type="button" class="ib-btn ib-primary" data-ib-rest="${kind}" data-ib-choice="${escapeHtml(choice.id)}" data-ib-character="${escapeHtml(character.uuid)}">${escapeHtml(l(`${T}.${kind}.pick`))}</button>`
      : "";
    return `<li>${text}${button}</li>`;
  });
  const held = heldLines(character, deps.port.worldTime(), l).map(
    (line) => `<li>${escapeHtml(line)}</li>`,
  );
  const section = (title: string, items: readonly string[]) =>
    items.length > 0
      ? `<section class="ib-card"><h3 class="ib-card-title">${escapeHtml(l(`${T}.panel.${title}`))}</h3><ul class="ib-list">${items.join("")}</ul></section>`
      : "";
  return `${section("waiting", waiting)}${section("held", held)}`;
}

/** Each button asks the owner's answer, the dialogs loaded on first use. */
export function wireRestButtons(
  root: Pick<ParentNode, "querySelectorAll">,
  deps: RestChooseDeps,
  choose: typeof chooseRest = chooseRest,
): void {
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    "[data-ib-rest]",
  )) {
    const { ibRest, ibChoice, ibCharacter } = button.dataset;
    if (
      (ibRest !== "gift" && ibRest !== "theater") ||
      !ibChoice ||
      !ibCharacter
    )
      continue;
    onPress(
      button,
      () => choose(ibRest, ibCharacter, ibChoice, deps),
      deps.onError,
    );
  }
}

/** The language key of what a room gives on rests, if anything. */
export function restNoteKey(subtype: string): string | undefined {
  const known =
    hasRestBenefit([subtype]) ||
    subtype === THEATER ||
    (FACILITY_CHARMS as readonly string[]).includes(subtype);
  return known ? `${T}.room.${subtype}` : undefined;
}
