import { MODULE_ID } from "../constants.ts";
import {
  readRequests,
  type ResearchRequest,
} from "../domain/research-requests.ts";
import { flag, FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Research waiting for the GM, as HTML (docs/PLAN.md 8.6): the list on
 * the Overview and the Turn Console, and the GM's buttons. Nothing here
 * sends a request, so the Turn Console's chunk can draw it without the
 * request code (research-buttons.ts wires the buttons).
 */
export type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.research`;

const VERBS: Readonly<Record<ResearchRequest["kind"], readonly string[]>> = {
  lore: ["write", "answered", "drop"],
  spies: ["write", "answered", "drop"],
  trinket: ["pick", "nothing"],
  news: ["write", "answered", "drop"],
  watch: ["write", "answered", "drop"],
};

/** The GM's main action on a request: the first of its buttons. */
const buttonClass = (i: number): string =>
  i === 0 ? "ib-btn ib-primary" : "ib-btn";

function itemText(request: ResearchRequest, l: Localize): string {
  const what = request.topic ? request.topic : l(`${T}.what.${request.kind}`);
  return l(`${T}.item`, { room: request.room, what });
}

/** The GM's buttons for one request, in a container of their own. */
export function researchButtonsHtml(
  characterUuid: string,
  request: ResearchRequest,
  l: Localize,
): string {
  const uuid = escapeHtml(characterUuid);
  const buttons = VERBS[request.kind].map(
    (verb, i) =>
      `<button type="button" class="${buttonClass(i)}" data-ib-research="${verb}" data-ib-request="${escapeHtml(request.id)}" data-ib-character="${uuid}">${escapeHtml(l(`${T}.button.${verb}`))}</button>`,
  );
  return `<div class="ib-research-buttons">${buttons.join("")}</div>`;
}

/** List items for the waiting requests; buttons for the GM only. */
export function researchItemsHtml(
  characterUuid: string,
  requests: readonly ResearchRequest[],
  gm: boolean,
  l: Localize,
): string {
  return requests
    .map(
      (request) =>
        `<li>${escapeHtml(itemText(request, l))}${gm ? researchButtonsHtml(characterUuid, request, l) : ""}</li>`,
    )
    .join("");
}

/** The waiting requests of a bastion, oldest first. */
export function waitingResearch(
  bastion: ActorDocument,
): readonly ResearchRequest[] {
  return Object.values(readRequests(flag(bastion, FLAG.researchRequests))).sort(
    (a, b) => a.at - b.at,
  );
}

/** The Overview's section: "For the GM", or "Waiting for the GM". */
export function researchPanelHtml(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: { readonly isGM: () => boolean },
  l: Localize,
): string {
  const requests = waitingResearch(bastion);
  if (requests.length === 0) return "";
  const gm = deps.isGM();
  const title = escapeHtml(l(`${T}.panel.${gm ? "gm" : "owner"}`));
  const items = researchItemsHtml(character.uuid, requests, gm, l);
  return `<section class="ib-section"><h3>${title}</h3><ul class="ib-list">${items}</ul></section>`;
}
