import { MODULE_ID } from "../constants.ts";
import {
  answerFits,
  readRequests,
  readResearchAnswer,
  requestOf,
  type ResearchAnswer,
  type ResearchRequest,
  type ResearchVerb,
} from "../domain/research-requests.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { deletion } from "./deletion.ts";
import { deliver } from "./delivery.ts";
import { flag, FLAG } from "./flags.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import { INHERIT, readersOf } from "./lore-journal.ts";
import { isFacility, type FacilityItem, type ItemDocument } from "./types.ts";

/**
 * The GM's answer to waiting research (docs/PLAN.md 8.6), on the active
 * GM's client, in the GM's chunk, in the character's queue: an answered
 * question's page is shown to the owners; a dropped one stays hidden; a
 * trinket the GM picked goes into the room's storage. Each ends the
 * request and tells the owners and the GMs. Only GMs may ask.
 */
const T = `${MODULE_ID}.research.card`;

/** What the GM's client answers, for the asking client's notice. */
const OUTCOMES: Readonly<Record<ResearchVerb, string>> = {
  answered: "answered",
  drop: "dropped",
  pick: "picked",
  nothing: "cleared",
};

interface PageDoc {
  readonly documentName?: unknown;
  readonly parent?: { update(data: object): Promise<unknown> } | null;
  update(data: object): Promise<unknown>;
}

interface Answering {
  readonly owned: Owned;
  readonly request: ResearchRequest;
  readonly deps: CircleDeps;
}

/** A noble's news has its own words for the GM's answer and drop. */
const NEWS_KEYS: Readonly<Record<string, string>> = {
  answered: "newsAnswered",
  answeredGone: "newsAnsweredGone",
  dropped: "newsDropped",
};

function say(a: Answering, key: string, data = {}): string {
  const news = a.request.kind === "news" ? NEWS_KEYS[key] : undefined;
  return a.deps.port.localize(`${T}.${news ?? key}`, {
    room: a.request.room,
    topic: a.request.topic,
    name: plainName(a.owned.character.name),
    ...data,
  });
}

async function end(a: Answering, line: string): Promise<void> {
  await a.owned.bastion.update({
    [`flags.${MODULE_ID}.${FLAG.researchRequests}.${a.request.id}`]: deletion(),
  });
  const room = a.owned.character.items.get(a.request.facilityId);
  await a.deps.port.createChatMessage(
    cardData(
      a.owned.character,
      room?.name ?? a.request.room,
      [line],
      a.deps,
      "research",
    ),
  );
}

/** Shows the page to the entry's readers; false when it is gone. */
async function showPage(a: Answering): Promise<boolean> {
  const uuid = a.request.pageUuid;
  const page = uuid
    ? ((await a.deps.port.fromUuid(uuid)) as PageDoc | null)
    : null;
  if (page?.documentName !== "JournalEntryPage") return false;
  await page.update({ "ownership.default": INHERIT });
  await page.parent?.update({ ownership: readersOf(a.owned.character) });
  return true;
}

async function answered(a: Answering): Promise<void> {
  const shown = await showPage(a);
  const title = a.request.topic || a.request.room;
  await end(
    a,
    shown
      ? say(a, "answered", {
          link: `@UUID[${a.request.pageUuid ?? ""}]{${title}}`,
        })
      : say(a, "answeredGone"),
  );
}

/** An item straight in a compendium pack: what the browser offers. */
async function pickedItem(
  uuid: string,
  a: Answering,
): Promise<ItemDocument | undefined> {
  const item = (await a.deps.port.fromUuid(uuid)) as
    | (ItemDocument & {
        readonly documentName?: unknown;
        readonly pack?: unknown;
      })
    | null;
  return item?.documentName === "Item" &&
    typeof item.pack === "string" &&
    !item.parent
    ? item
    : undefined;
}

async function picked(
  a: Answering,
  uuid: string,
): Promise<GmAnswer | undefined> {
  const item = await pickedItem(uuid, a);
  if (!item) return refused("missing");
  const room = a.owned.character.items.get(a.request.facilityId);
  const facility = isFacility(room) ? room : undefined;
  const items = [{ uuid, quantity: 1 }];
  await deliver(
    { target: facility ? "bastion" : "general", items, gold: 0 },
    a.owned.character,
    facility ?? ({ id: a.request.facilityId } as FacilityItem),
    a.deps.port,
  );
  await end(a, say(a, "picked", { item: plainName(item.name) }));
  return undefined;
}

async function act(a: Answering, answer: ResearchAnswer): Promise<GmAnswer> {
  if (answer.action === "answered") await answered(a);
  else if (answer.action === "drop") await end(a, say(a, "dropped"));
  else if (answer.action === "nothing") await end(a, say(a, "noTrinket"));
  else {
    const refusal = await picked(a, answer.uuid ?? "");
    if (refusal) return refusal;
  }
  return { ok: true, value: OUTCOMES[answer.action] };
}

export async function answerResearch(
  owned: Owned,
  raw: unknown,
  caller: Caller,
  deps: CircleDeps,
): Promise<GmAnswer> {
  if (!caller.isGM) return refused("forbidden");
  const answer = readResearchAnswer(raw);
  if (!answer) return refused("malformed");
  const requests = readRequests(flag(owned.bastion, FLAG.researchRequests));
  const request = requestOf(requests, answer.requestId);
  if (!request) return refused("missing");
  if (!answerFits(request.kind, answer.action)) return refused("malformed");
  return act({ owned, request, deps }, answer);
}

/**
 * dnd5e's Compendium Browser for the trinket: Common physical items, not
 * mundane ones. Without the item types locked, the browser lists none.
 */
export const TRINKET_FILTERS = Object.freeze({
  filters: {
    locked: {
      documentClass: "Item",
      types: new Set([
        "weapon",
        "equipment",
        "consumable",
        "tool",
        "loot",
        "container",
      ]),
      additional: { rarity: { common: 1, _blank: -1 } },
    },
  },
});
