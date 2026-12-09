import { MODULE_ID } from "../constants.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { tell } from "./benefit-common.ts";
import { plainName } from "./circle.ts";
import {
  askGmQuestion,
  type QuestionDeps,
  type RoomContext,
} from "./research-done.ts";
import { orderRecordOf } from "./room-store.ts";
import type { FacilityItem } from "./types.ts";
import { takeDeparted } from "./visitors.ts";

/**
 * The Lords' Alliance Noble Residence's finished Recruit
 * (docs/PLAN-FAERUN-ROOMS.md 3.3), on the active GM's client, in the GM's
 * chunk, in the character's queue: a d2 at the end, as the Harper's. Even,
 * a noble came and stayed, and the news the owner asked for becomes a
 * hidden page in their lore journal and a request the GM answers, as
 * research; odd, nobody accepted. An attack in the noble's week sent
 * them away: no die, no news. Each ends with a card.
 */
const T = `${MODULE_ID}.faerun`;
const ROLL = "1d2";

type Say = (key: string, data?: Readonly<Record<string, string>>) => string;

/** The news the GM's client recorded when the order was issued. */
function newsOf(ctx: RoomContext) {
  const note = orderRecordOf(ctx.bastion, ctx.facility.id)?.note;
  return note?.kind === "news" ? note : undefined;
}

async function askNews(ctx: RoomContext, say: Say, roll: string) {
  const news = newsOf(ctx);
  await askGmQuestion(ctx, {
    kind: "news",
    topic: news?.who ?? "",
    title: news ? `${ctx.room}: ${news.who}` : say("news.title"),
    lines: [
      news ? say("news.asked", news) : say("news.unasked"),
      say("news.tells"),
    ],
    card: say("card.nobleCame", { roll }),
  });
}

export async function nobleDone(
  facility: FacilityItem,
  deps: QuestionDeps,
): Promise<void> {
  const character = facility.parent;
  const bastion = character && findBastionActor(character, deps.port);
  if (!character || !bastion) return;
  const room = plainName(facility.name);
  const name = plainName(character.name);
  const say: Say = (key, data = {}) =>
    deps.port.localize(`${T}.${key}`, { room, name, ...data });
  if (await takeDeparted(bastion, facility.id)) {
    await tell(character, facility, say("card.nobleLeft"), deps);
    return;
  }
  const { total } = await deps.port.roll(ROLL);
  const roll = String(total);
  if (total % 2 !== 0) {
    await tell(character, facility, say("card.nobleNone", { roll }), deps);
    return;
  }
  await askNews({ character, facility, bastion, room, deps }, say, roll);
}
