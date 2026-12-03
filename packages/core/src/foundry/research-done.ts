import { MODULE_ID } from "../constants.ts";
import {
  legendLore,
  PUB,
  trinketFound,
  type ResearchNote,
} from "../domain/research.ts";
import {
  hasRoomFor,
  readRequests,
  type RequestKind,
  type ResearchRequest,
} from "../domain/research-requests.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { deliver } from "./delivery.ts";
import { flag, FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import {
  addQuestionPage,
  loreJournalOf,
  type LoreJournals,
} from "./lore-journal.ts";
import { recordedNote } from "./research-note.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * A lore room's finished research (docs/PLAN.md 8.6), on the active GM's
 * client, in the GM's chunk. The note comes from the order record: a
 * topic or a spies' report becomes a hidden page in the owner's lore
 * journal and a request on the GM's to-do; the Trophy Room's hunt rolls
 * its die and, on an even face, draws a Common implement from the DMG's
 * table into the room's storage, or leaves the pick to the GM. Each ends
 * with a card to the owners and the GMs. The caller holds the queue.
 */
export interface OutcomeDeps extends CircleDeps {
  readonly journals: LoreJournals;
  /** The GM's turn count of the bastion. */
  readonly turnOf: (bastion: ActorDocument) => number;
  /** A Common implement's item uuid from the DMG's table; none without it. */
  readonly drawImplement: () => Promise<string | undefined>;
}

const T = `${MODULE_ID}.research`;
const TRINKET_DIE = "1d2";

interface Context {
  readonly character: ActorDocument;
  readonly facility: FacilityItem;
  readonly bastion: ActorDocument;
  readonly room: string;
  readonly deps: OutcomeDeps;
}

const say = (
  ctx: Context,
  key: string,
  data: Readonly<Record<string, string>> = {},
): string =>
  ctx.deps.port.localize(`${T}.${key}`, {
    room: ctx.room,
    name: plainName(ctx.character.name),
    ...data,
  });

async function tell(ctx: Context, line: string, requestId?: string) {
  await ctx.deps.port.createChatMessage(
    cardData(
      ctx.character,
      ctx.facility.name,
      [line],
      ctx.deps,
      "research",
      requestId ? { requestId } : {},
    ),
  );
}

/** The page's text: the question in our own words, then room for the answer. */
function pageHtml(ctx: Context, kind: RequestKind, topic: string): string {
  const subtype = roomKind(ctx.facility);
  const lines =
    kind === "spies"
      ? [
          say(ctx, "page.spies"),
          ...(topic ? [say(ctx, "page.creature", { creature: topic })] : []),
        ]
      : [
          topic ? say(ctx, "page.topic", { topic }) : say(ctx, "page.noTopic"),
          say(ctx, legendLore(subtype) ? "page.legend" : "page.facts"),
        ];
  const body = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  return `${body}<h3>${escapeHtml(say(ctx, "page.answer"))}</h3><p></p>`;
}

async function saveRequest(
  ctx: Context,
  request: Omit<ResearchRequest, "id" | "turn" | "at">,
): Promise<string> {
  const id = ctx.deps.port.randomId();
  const full: ResearchRequest = {
    ...request,
    id,
    turn: ctx.deps.turnOf(ctx.bastion),
    at: ctx.deps.port.worldTime(),
  };
  await ctx.bastion.update({
    [`flags.${MODULE_ID}.${FLAG.researchRequests}.${id}`]: full,
  });
  return id;
}

const isFull = (bastion: ActorDocument): boolean =>
  !hasRoomFor(readRequests(flag(bastion, FLAG.researchRequests)));

/** A lore question or a spies' report: a hidden page and a request. */
async function askGm(ctx: Context, kind: RequestKind, topic: string) {
  if (isFull(ctx.bastion)) {
    await tell(ctx, say(ctx, "card.full"));
    return;
  }
  const entry = await loreJournalOf(ctx.character, ctx.bastion, ctx.deps);
  const title = topic ? `${ctx.room}: ${topic}` : say(ctx, "page.title");
  const page = await addQuestionPage(entry, title, pageHtml(ctx, kind, topic));
  const facilityId = ctx.facility.id;
  const id = await saveRequest(ctx, {
    kind,
    facilityId,
    room: ctx.room,
    topic,
    ...(page ? { pageUuid: page.uuid } : {}),
  });
  const key =
    kind === "spies" ? "card.spies" : topic ? "card.lore" : "card.noTopic";
  await tell(ctx, say(ctx, key, { topic }), id);
}

/** The implement drawn, if its item can still be loaded. */
async function drawnItem(
  ctx: Context,
): Promise<{ readonly uuid: string; readonly name: string } | undefined> {
  const uuid = await ctx.deps.drawImplement();
  if (!uuid) return undefined;
  const item = (await ctx.deps.port.fromUuid(uuid)) as {
    readonly documentName?: unknown;
    readonly name?: unknown;
  } | null;
  return item?.documentName === "Item" && typeof item.name === "string"
    ? { uuid, name: plainName(item.name) }
    : undefined;
}

async function huntTrinket(ctx: Context): Promise<void> {
  const { total } = await ctx.deps.port.roll(TRINKET_DIE);
  const roll = String(total);
  if (!trinketFound(total)) {
    await tell(ctx, say(ctx, "card.nothing", { roll }));
    return;
  }
  const item = await drawnItem(ctx);
  if (item) {
    const items = [{ uuid: item.uuid, quantity: 1 }];
    await deliver(
      { target: "bastion", items, gold: 0 },
      ctx.character,
      ctx.facility,
      ctx.deps.port,
    );
    await tell(ctx, say(ctx, "card.found", { roll, item: item.name }));
    return;
  }
  if (isFull(ctx.bastion)) {
    await tell(ctx, say(ctx, "card.full"));
    return;
  }
  const id = await saveRequest(ctx, {
    kind: "trinket",
    facilityId: ctx.facility.id,
    room: ctx.room,
    topic: "",
  });
  await tell(ctx, say(ctx, "card.pick", { roll }), id);
}

/** What the room was asked, or a question without a topic. */
function noteFor(facility: FacilityItem, recorded: ResearchNote | null) {
  if (recorded) return recorded;
  return roomKind(facility) === PUB
    ? ({ kind: "spies", creature: "" } as const)
    : ({ kind: "lore", topic: "" } as const);
}

export async function researchDone(
  facility: FacilityItem,
  deps: OutcomeDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  const ctx: Context = {
    character,
    facility,
    bastion,
    room: plainName(facility.name),
    deps,
  };
  const note = noteFor(facility, recordedNote(facility, bastion));
  if (note.kind === "trinket") await huntTrinket(ctx);
  else if (note.kind === "spies") await askGm(ctx, "spies", note.creature);
  else await askGm(ctx, "lore", note.topic);
}
