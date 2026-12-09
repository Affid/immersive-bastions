import { MODULE_ID } from "../constants.ts";
import { INQUISITIVE_AGENCY } from "../domain/khorvaire-rooms.ts";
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
import { settledNow } from "./travel-done.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * A lore room's finished research (docs/PLAN.md 8.6), on the active GM's
 * client, in the GM's chunk. The note comes from the order record: a
 * topic, a spies' report or the Inquisitive Agency's watch becomes a
 * hidden page in the owner's lore journal and a request on the GM's
 * to-do; the Trophy Room's hunt rolls its die and, on an even face, draws
 * a Common implement from the DMG's table into the room's storage, or
 * leaves the pick to the GM. Each ends with a card to the owners and the
 * GMs. An Agency settling after a move gives nothing else
 * (docs/PLAN-KHORVAIRE-ROOMS.md 5). The caller holds the queue.
 */
export interface QuestionDeps extends CircleDeps {
  readonly journals: LoreJournals;
  /** The GM's turn count of the bastion. */
  readonly turnOf: (bastion: ActorDocument) => number;
}

export interface OutcomeDeps extends QuestionDeps {
  /** A Common implement's item uuid from the DMG's table; none without it. */
  readonly drawImplement: () => Promise<string | undefined>;
}

const T = `${MODULE_ID}.research`;
const TRINKET_DIE = "1d2";

/** The finished order's room, its owner and their bastion. */
export interface RoomContext<D extends QuestionDeps = QuestionDeps> {
  readonly character: ActorDocument;
  readonly facility: FacilityItem;
  readonly bastion: ActorDocument;
  readonly room: string;
  readonly deps: D;
}

type Context = RoomContext<OutcomeDeps>;

const say = (
  ctx: RoomContext,
  key: string,
  data: Readonly<Record<string, string>> = {},
): string =>
  ctx.deps.port.localize(`${T}.${key}`, {
    room: ctx.room,
    name: plainName(ctx.character.name),
    ...data,
  });

async function tell(ctx: RoomContext, line: string, requestId?: string) {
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

/** The page's question, in our own words. */
function pageLines(
  ctx: Context,
  kind: "lore" | "spies",
  topic: string,
): readonly string[] {
  if (kind === "spies")
    return [
      say(ctx, "page.spies"),
      ...(topic ? [say(ctx, "page.creature", { creature: topic })] : []),
    ];
  return [
    topic ? say(ctx, "page.topic", { topic }) : say(ctx, "page.noTopic"),
    say(ctx, legendLore(roomKind(ctx.facility)) ? "page.legend" : "page.facts"),
  ];
}

async function saveRequest(
  ctx: RoomContext,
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

/** A question for the GM, in the module's own words. */
export interface GmQuestion {
  readonly kind: Exclude<RequestKind, "trinket">;
  /** What the GM's list shows; empty when nothing was given. */
  readonly topic: string;
  readonly title: string;
  /** The page's paragraphs; room for the answer follows. */
  readonly lines: readonly string[];
  /** The card's line, which names the request. */
  readonly card: string;
}

/**
 * A question for the GM (research's, a noble's news): a hidden page in
 * the owner's lore journal, a request the GM answers with Write,
 * Answered or Drop, and a card. None when too many wait.
 */
export async function askGmQuestion(
  ctx: RoomContext,
  question: GmQuestion,
): Promise<void> {
  if (isFull(ctx.bastion)) {
    await tell(ctx, say(ctx, "card.full"));
    return;
  }
  const entry = await loreJournalOf(ctx.character, ctx.bastion, ctx.deps);
  const body = question.lines.map((line) => `<p>${escapeHtml(line)}</p>`);
  const answer = `<h3>${escapeHtml(say(ctx, "page.answer"))}</h3><p></p>`;
  const page = await addQuestionPage(
    entry,
    question.title,
    `${body.join("")}${answer}`,
  );
  const id = await saveRequest(ctx, {
    kind: question.kind,
    facilityId: ctx.facility.id,
    room: ctx.room,
    topic: question.topic,
    ...(page ? { pageUuid: page.uuid } : {}),
  });
  await tell(ctx, question.card, id);
}

/** A lore question or a spies' report: a hidden page and a request. */
async function askGm(ctx: Context, kind: "lore" | "spies", topic: string) {
  const key =
    kind === "spies" ? "card.spies" : topic ? "card.lore" : "card.noTopic";
  await askGmQuestion(ctx, {
    kind,
    topic,
    title: topic ? `${ctx.room}: ${topic}` : say(ctx, "page.title"),
    lines: pageLines(ctx, kind, topic),
    card: say(ctx, key, { topic }),
  });
}

/** The Inquisitive Agency's report on the person named; no die. */
async function askWatch(ctx: Context, person: string) {
  const asked = person ? { person } : undefined;
  await askGmQuestion(ctx, {
    kind: "watch",
    topic: person,
    title: asked ? `${ctx.room}: ${person}` : say(ctx, "page.title"),
    lines: [
      asked ? say(ctx, "page.watch", asked) : say(ctx, "page.watchNobody"),
      say(ctx, "page.watchWhat"),
    ],
    card: asked ? say(ctx, "card.watch", asked) : say(ctx, "card.watchNobody"),
  });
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

/** What the room was asked, or its question with nothing given. */
function noteFor(
  facility: FacilityItem,
  recorded: ResearchNote | null,
): ResearchNote {
  if (recorded) return recorded;
  const kind = roomKind(facility);
  if (kind === PUB) return { kind: "spies", creature: "" };
  return kind === INQUISITIVE_AGENCY
    ? { kind: "watch", person: "" }
    : { kind: "lore", topic: "" };
}

export async function researchDone(
  facility: FacilityItem,
  deps: OutcomeDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  // After a move, the Agency's first Research builds its network.
  if (await settledNow(facility, "network", deps)) return;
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
  else if (note.kind === "lore") await askGm(ctx, "lore", note.topic);
  else if (note.kind === "watch") await askWatch(ctx, note.person);
}
