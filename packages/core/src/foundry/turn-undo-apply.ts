import { MODULE_ID } from "../constants.ts";
import type { FieldWrite, UndoPlan } from "../domain/turn-plan.ts";
import type { Json } from "../domain/turn-undo.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { SnapshotEnv } from "./turn-snapshot.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Writes an undo plan (docs/PLAN-REVERT.md 3.12), on the active GM's
 * client, in order: facilities, the character's items, coins and effects,
 * staff, stored items, pages, dnd5e's card, the GM's state, then the
 * bastion actor in one update with the log's entry removed. A write that
 * fails, or a document gone since the check, stops it; the error says
 * which steps were done.
 */

/** What the writes read: the same documents the snapshots read. */
export type UndoWriteEnv = SnapshotEnv;

interface EffectOwner {
  deleteEmbeddedDocuments(
    type: "ActiveEffect",
    ids: readonly string[],
  ): Promise<unknown>;
  createEmbeddedDocuments(
    type: "ActiveEffect",
    data: readonly object[],
    options?: object,
  ): Promise<unknown>;
}

export type UndoStep =
  | "facilities"
  | "character"
  | "effects"
  | "staff"
  | "storage"
  | "pages"
  | "cards"
  | "gm"
  | "bastion";

/** An undo that stopped part way, with the steps it finished. */
export class UndoStopped extends Error {
  readonly done: readonly UndoStep[];
  readonly failed: UndoStep;

  constructor(
    done: readonly UndoStep[],
    failed: UndoStep,
    options?: { cause: unknown },
  ) {
    super(`The bastion turn's undo stopped at ${failed}`, options);
    this.done = done;
    this.failed = failed;
  }
}

const idOf = (doc: string): string => doc.slice(doc.lastIndexOf(":") + 1);

/** A document the plan checked a moment ago; gone now, the undo stops. */
function must<T>(found: T | undefined, doc: string): T {
  if (found === undefined) throw new Error(`${doc} is gone since the check`);
  return found;
}

/** One document's writes as an update, removed fields as deletions. */
function updateOf(writes: readonly FieldWrite[]): Record<string, unknown> {
  return Object.fromEntries(
    writes.map((w) => [w.path, w.value === undefined ? deletion() : w.value]),
  );
}

function writesBy(plan: UndoPlan, prefix: string): Map<string, FieldWrite[]> {
  const groups = new Map<string, FieldWrite[]>();
  for (const w of plan.fields.filter((f) => f.doc.startsWith(prefix)))
    groups.set(w.doc, [...(groups.get(w.doc) ?? []), w]);
  return groups;
}

/** Items of one actor: field writes as one batch. */
async function updateItems(
  actor: ActorDocument,
  plan: UndoPlan,
  prefix: string,
) {
  const updates = [...writesBy(plan, prefix)].map(([doc, writes]) => ({
    _id: idOf(doc),
    ...updateOf(writes),
  }));
  if (updates.length > 0) await actor.updateEmbeddedDocuments("Item", updates);
}

async function deleteItems(
  actor: ActorDocument,
  plan: UndoPlan,
  prefix: string,
) {
  for (const doc of plan.remove.filter((d) => d.startsWith(prefix)))
    await must(actor.items.get(idOf(doc)), doc).delete?.();
}

async function characterStep(character: ActorDocument, plan: UndoPlan) {
  await updateItems(character, plan, "item:character:");
  await deleteItems(character, plan, "item:character:");
  const coins = plan.coins.find((c) => c.doc === "character");
  if (coins) await character.update({ "system.currency": coins.value });
}

async function effectsStep(character: ActorDocument, plan: UndoPlan) {
  const owner = character as unknown as EffectOwner;
  const made = plan.remove.filter((d) => d.startsWith("effect:")).map(idOf);
  if (made.length > 0)
    await owner.deleteEmbeddedDocuments("ActiveEffect", made);
  const back = plan.restore.map((d) => d.data as object);
  if (back.length > 0)
    await owner.createEmbeddedDocuments("ActiveEffect", back, { keepId: true });
}

async function staffStep(
  character: ActorDocument,
  plan: UndoPlan,
  env: UndoWriteEnv,
) {
  const staff = (doc: string) =>
    env.port.staffOf(character).find((a) => a.id === idOf(doc));
  for (const [doc, writes] of writesBy(plan, "staff:"))
    await must(staff(doc), doc).update(updateOf(writes));
  for (const doc of plan.remove.filter((d) => d.startsWith("staff:")))
    await must(staff(doc), doc).delete?.();
}

async function pagesStep(
  bastion: ActorDocument,
  plan: UndoPlan,
  env: UndoWriteEnv,
) {
  const journalId = flag(bastion, FLAG.loreJournal);
  const journal =
    typeof journalId === "string" ? env.journals.get(journalId) : undefined;
  const pages = journal ? [...journal.pages] : [];
  for (const doc of plan.remove.filter((d) => d.startsWith("page:"))) {
    const pageId = doc.slice(doc.lastIndexOf(".") + 1);
    await must(
      pages.find((p) => p.id === pageId),
      doc,
    ).delete?.();
  }
}

/** dnd5e's turn cards: nothing from an undone turn can be claimed. */
async function cardsStep(plan: UndoPlan, env: UndoWriteEnv) {
  for (const id of plan.cards) {
    const message = env.messages().find((m) => m.id === id);
    const system = (message?.system ?? {}) as { items?: unknown };
    const items = Array.isArray(system.items) ? system.items : [];
    await message?.update({
      "system.items": items.map((i: unknown) => ({
        ...(i as object),
        claimed: true,
      })),
      "system.gold.claimed": true,
    });
  }
}

async function bastionStep(
  bastion: ActorDocument,
  plan: UndoPlan,
  turn: number,
) {
  const coins = plan.coins.find((c) => c.doc === "bastion");
  await bastion.update({
    ...updateOf(plan.fields.filter((f) => f.doc === "bastion")),
    ...(coins ? { "system.currency": coins.value } : {}),
    [`flags.${MODULE_ID}.turnLog.${String(turn)}`]: deletion(),
  });
}

async function gmStep(
  bastion: ActorDocument,
  plan: UndoPlan,
  env: UndoWriteEnv,
) {
  const patch = Object.fromEntries(
    plan.fields
      .filter((f) => f.doc === "gm" && f.value !== undefined)
      .map((f): [string, Json | undefined] => [f.path, f.value]),
  );
  if (Object.keys(patch).length > 0) await env.gm.update(bastion.id, patch);
}

export async function applyUndo(
  character: ActorDocument,
  bastion: ActorDocument,
  plan: UndoPlan,
  turn: number,
  env: UndoWriteEnv,
): Promise<void> {
  const steps: readonly [UndoStep, () => Promise<void>][] = [
    ["facilities", () => updateItems(character, plan, "facility:")],
    ["character", () => characterStep(character, plan)],
    ["effects", () => effectsStep(character, plan)],
    ["staff", () => staffStep(character, plan, env)],
    [
      "storage",
      async () => {
        await updateItems(bastion, plan, "item:bastion:");
        await deleteItems(bastion, plan, "item:bastion:");
      },
    ],
    ["pages", () => pagesStep(bastion, plan, env)],
    ["cards", () => cardsStep(plan, env)],
    // The turn count before the log's entry goes: the entry is the
    // record a GM needs to finish by hand if a step fails.
    ["gm", () => gmStep(bastion, plan, env)],
    ["bastion", () => bastionStep(bastion, plan, turn)],
  ];
  const done: UndoStep[] = [];
  for (const [step, run] of steps) {
    try {
      await run();
    } catch (error: unknown) {
      throw new UndoStopped(done, step, { cause: error });
    }
    done.push(step);
  }
}
