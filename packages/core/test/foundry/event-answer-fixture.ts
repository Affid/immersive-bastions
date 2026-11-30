import { vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import { PRESENT, type Presence } from "../../src/domain/turn-mode.ts";
import {
  answerChoice,
  type AnswerDeps,
} from "../../src/foundry/event-answer.ts";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import type { PackReach } from "../../src/foundry/live-packs.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
} from "../fakes.ts";

/** Shared by the event answer tests: a bastion with open choices. */
export const M = "immersive-bastions";
export const PLAYER: Caller = { id: "player1", isGM: false };
export const GM: Caller = { id: "gm1", isGM: true };

export interface FixtureOptions {
  readonly presence?: Presence;
  readonly reach?: PackReach;
  readonly defenders?: readonly string[];
  readonly hirelings?: readonly string[];
}

export async function answerFixture(options: FixtureOptions = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "barrack", {
    defenders: {
      value: options.defenders ?? ["Actor.d1", "Actor.d1"],
      max: 12,
    },
    hirelings: { value: options.hirelings ?? ["Actor.h1"], max: 1 },
  });
  const bastion = await ensureStorage(world, character);
  const makeScroll = vi.fn((spell: { name?: string }) =>
    Promise.resolve({
      name: `Spell Scroll: ${spell.name ?? ""}`,
      type: "consumable",
      system: { type: { value: "scroll" }, rarity: "uncommon" },
    }),
  );
  const deps: AnswerDeps = {
    port: world.port,
    settings: () => ({
      ...DEFAULT_SETTINGS,
      eventTable: "",
      confirmEvents: false,
    }),
    gmIds: () => ["gm1"],
    turnOf: () => 4,
    packAccess: vi.fn(() => options.reach ?? "see"),
    presence: () => options.presence ?? PRESENT,
    makeScroll,
  };
  return { world, character, facility, bastion, deps, makeScroll };
}

export type AnswerCtx = Awaited<ReturnType<typeof answerFixture>>;

export async function openChoice(
  bastion: FakeActor,
  choice: Record<string, unknown>,
): Promise<void> {
  await bastion.setFlag(M, `eventChoices.${String(choice.id)}`, choice);
}

export async function openEntry(
  bastion: FakeActor,
  id: string,
  source: "event" | "bribe",
  facilityId = "",
): Promise<void> {
  await bastion.setFlag(
    M,
    `ledger.${id}`,
    createEntry({
      id,
      facilityId,
      source,
      amountGp: 500,
      status: "awaiting",
      createdAt: 0,
    }),
  );
}

export function answer(
  ctx: AnswerCtx,
  choiceId: string,
  reply: object,
  caller: Caller = PLAYER,
) {
  return answerChoice(
    { character: ctx.character, bastion: ctx.bastion },
    { characterUuid: ctx.character.uuid, choiceId, answer: reply },
    caller,
    ctx.deps,
  );
}

export const said = (value: string) => ({ ok: true, value });

export const choicesOf = (bastion: FakeActor) =>
  (bastion.getFlag(M, "eventChoices") ?? {}) as Record<string, unknown>;

export const lastCard = (world: ReturnType<typeof fakeWorld>) =>
  world.messages.at(-1) as {
    content: string;
    flags: Record<string, Record<string, unknown>>;
  };
