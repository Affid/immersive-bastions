import { MODULE_ID } from "../constants.ts";
import {
  readRequests,
  type ResearchRequest,
} from "../domain/research-requests.ts";
import { flag, FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Research waiting for the GM, as HTML (docs/PLAN.md 8.6): a card per
 * request on the Overview and the Turn Console, and the GM's buttons.
 * Nothing here sends a request, so the Turn Console's chunk can draw it
 * without the request code (research-buttons.ts wires the buttons).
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

/** The order a request came from, named by dnd5e: the noble's is Recruit. */
const orderOf = (kind: ResearchRequest["kind"]): string =>
  kind === "news" ? "recruit" : "research";

/** The GM's main action on a request: the first of its buttons. */
const buttonClass = (i: number): string =>
  i === 0 ? "ib-btn ib-primary" : "ib-btn";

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
  return `<div class="ib-row ib-research-buttons">${buttons.join("")}</div>`;
}

/**
 * A request as a card: the room and its order ("Library Research"), the
 * player's words or what the request is, and the buttons for the GM.
 */
function researchCardHtml(
  characterUuid: string,
  request: ResearchRequest,
  gm: boolean,
  l: Localize,
): string {
  const order = l(`DND5E.FACILITY.Orders.${orderOf(request.kind)}.inf`);
  const title = l(`${T}.cardTitle`, { room: request.room, order });
  const text = request.topic || l(`${T}.what.${request.kind}`);
  const buttons = gm ? researchButtonsHtml(characterUuid, request, l) : "";
  return `<li class="ib-card"><h4 class="ib-card-title">${escapeHtml(title)}</h4><p>${escapeHtml(text)}</p>${buttons}</li>`;
}

/** A card per waiting request; buttons for the GM only. */
export function researchItemsHtml(
  characterUuid: string,
  requests: readonly ResearchRequest[],
  gm: boolean,
  l: Localize,
): string {
  return requests
    .map((request) => researchCardHtml(characterUuid, request, gm, l))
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
  return `<section class="ib-card"><h3 class="ib-card-title">${title}</h3><ul class="ib-list">${items}</ul></section>`;
}
