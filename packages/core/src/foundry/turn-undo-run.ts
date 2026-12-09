import { MODULE_ID } from "../constants.ts";
import {
  blockerLines,
  ownersLines,
  undoLines,
  type LineIcon,
  type LineNames,
  type UndoLine,
} from "../domain/turn-lines.ts";
import {
  newestEntry,
  readTurnLog,
  type TurnLogEntry,
} from "../domain/turn-log.ts";
import { planUndo } from "../domain/turn-plan.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { deletion } from "./deletion.ts";
import { flag } from "./flags.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import { escapeHtml, goldText, plainName } from "./html.ts";
import { recording } from "./turn-log-write.ts";
import {
  applyUndo,
  UndoStopped,
  type UndoWriteEnv,
} from "./turn-undo-apply.ts";
import { readSnapshot } from "./turn-snapshot.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Undoing a character's last bastion turn (docs/PLAN-REVERT.md 3.3 to
 * 3.12): the preview the Turn Console shows, and the request's work on
 * the active GM's client, all or nothing, with a card to the owners.
 */

export interface UndoEnv extends UndoWriteEnv {
  /** A run of weeks is under way on this client. */
  readonly isRunning: () => boolean;
  /** The character's owners and the GMs, for the card. */
  readonly recipients: (character: ActorDocument) => readonly string[];
  /** Forgets the character's last advance, so the turn can be played again. */
  readonly forget?: (characterUuid: string) => void;
  readonly onError: (error: unknown) => void;
}

export type UndoState = "ready" | "blocked" | "busy" | "missing";

export interface PreviewLine {
  readonly icon: LineIcon;
  readonly text: string;
}

export interface UndoPreview {
  readonly uuid: string;
  readonly name: string;
  readonly img: string | null;
  readonly bastionName: string;
  readonly turn: number;
  readonly days: number;
  readonly state: UndoState;
  /** Why there is no undo record, when missing. */
  readonly reason?: string;
  readonly lines: readonly PreviewLine[];
  readonly blockers: readonly PreviewLine[];
}

const T = `${MODULE_ID}.revert`;

function newest(bastion: ActorDocument): TurnLogEntry | undefined {
  return newestEntry(readTurnLog(flag(bastion, "turnLog")));
}

function namesFor(
  character: ActorDocument,
  bastion: ActorDocument,
  env: UndoEnv,
): LineNames {
  const unknown = env.port.localize(`${T}.unknown`);
  return {
    character: character.name,
    facility: (id) => character.items.get(id)?.name ?? unknown,
    item: (doc) => {
      const id = doc.slice(doc.lastIndexOf(":") + 1);
      const owner = doc.startsWith("item:bastion:") ? bastion : character;
      return owner.items.get(id)?.name ?? unknown;
    },
    staff: (doc) => {
      const id = doc.slice(doc.lastIndexOf(":") + 1);
      return (
        env.port.staffOf(character).find((a) => a.id === id)?.name ?? unknown
      );
    },
  };
}

/** A line in the GM's words; dnd5e names the order and writes gold. */
export function lineText(
  line: UndoLine,
  kind: "line" | "block",
  env: Pick<UndoEnv, "port">,
): string {
  const { order, event, gold, ...rest } = line.data;
  const data = {
    ...rest,
    ...(gold ? { gold: goldText(Number(gold)) } : {}),
    ...(order
      ? { order: env.port.localize(`DND5E.FACILITY.Orders.${order}.inf`) }
      : {}),
    ...(event
      ? { event: env.port.localize(`${MODULE_ID}.events.names.${event}`) }
      : {}),
  };
  return env.port.localize(`${T}.${kind}.${line.key}`, data);
}

interface Checked {
  readonly entry: TurnLogEntry;
  readonly state: UndoState;
  readonly lines: readonly UndoLine[];
  readonly blockers: readonly UndoLine[];
  readonly plan?: ReturnType<typeof planUndo>;
}

function check(
  character: ActorDocument,
  bastion: ActorDocument,
  env: UndoEnv,
): Checked | undefined {
  const entry = newest(bastion);
  if (!entry) return undefined;
  const { undo } = entry;
  if (!undo) return { entry, state: "missing", lines: [], blockers: [] };
  const busy = env.isRunning() || recording(character.uuid);
  const names = namesFor(character, bastion, env);
  const lines = undoLines(entry, undo, names);
  if (busy) return { entry, state: "busy", lines, blockers: [] };
  const plan = planUndo(undo, readSnapshot(character, bastion, env));
  const blockers = blockerLines(plan.blockers, undo, names);
  const state = blockers.length > 0 ? "blocked" : "ready";
  return { entry, state, lines, blockers, plan };
}

const bastionNameOf = (character: ActorDocument): string => {
  const { bastion } = character.system as { bastion?: { name?: unknown } };
  return typeof bastion?.name === "string" ? bastion.name : "";
};

/** The console's preview: each character whose last turn has an entry. */
export function previewUndo(
  characters: readonly ActorDocument[],
  env: UndoEnv,
): readonly UndoPreview[] {
  return characters.flatMap((character) => {
    const bastion = findBastionActor(character, env.port);
    const checked = bastion ? check(character, bastion, env) : undefined;
    if (!checked) return [];
    const { entry } = checked;
    const text = (kind: "line" | "block") => (l: UndoLine) => ({
      icon: l.icon,
      text: lineText(l, kind, env),
    });
    return [
      {
        uuid: character.uuid,
        name: character.name,
        img: character.img ?? null,
        bastionName: bastionNameOf(character),
        turn: entry.turn,
        days: entry.days,
        state: checked.state,
        ...(entry.noUndo
          ? { reason: env.port.localize(`${T}.noUndo.${entry.noUndo}`) }
          : {}),
        lines: checked.lines.map(text("line")),
        blockers: checked.blockers.map(text("block")),
      },
    ];
  });
}

/** Whether any character's last turn can be looked at for an undo. */
export function undoable(
  characters: readonly ActorDocument[],
  env: Pick<UndoEnv, "port">,
): boolean {
  return characters.some((character) => {
    const bastion = findBastionActor(character, env.port);
    return bastion ? newest(bastion)?.undo !== undefined : false;
  });
}

/** A card's text: names stripped of what Foundry's enrichers read. */
const cardText = (text: string): string => escapeHtml(plainName(text));

function cardHtml(title: string, lines: readonly string[]): string {
  const items = lines.map((l) => `<li>${cardText(l)}</li>`).join("");
  return `<p><strong>${cardText(title)}</strong></p>${items ? `<ul>${items}</ul>` : ""}`;
}

/** The card; one that fails is reported, the undo already done. */
async function tell(
  character: ActorDocument,
  title: string,
  lines: readonly string[],
  env: UndoEnv,
): Promise<void> {
  await env.port
    .createChatMessage({
      content: cardHtml(title, lines),
      whisper: [...env.recipients(character)],
      speaker: { alias: plainName(character.name) },
      flags: { [MODULE_ID]: { card: "revert", actorUuid: character.uuid } },
    })
    .catch(env.onError);
}

/** The turn the request names, if it names one. */
function askedTurn(raw: unknown): number | undefined | null {
  const turn = (raw as { turn?: unknown } | null)?.turn;
  if (turn === undefined) return undefined;
  return Number.isSafeInteger(turn) && (turn as number) >= 0
    ? (turn as number)
    : null;
}

/** Stops part way: the GM hears what was undone; the record goes. */
async function stopped(
  character: ActorDocument,
  bastion: ActorDocument,
  entry: TurnLogEntry,
  error: UndoStopped,
  env: UndoEnv,
): Promise<GmAnswer> {
  env.onError(error);
  // Gone already when the bastion's own step went through.
  if (newest(bastion)?.turn === entry.turn)
    await bastion
      .update({
        [`flags.${MODULE_ID}.turnLog.${String(entry.turn)}.undo`]: deletion(),
      })
      .catch(env.onError);
  const steps = (list: readonly string[]) =>
    list.map((s) => env.port.localize(`${T}.step.${s}`)).join(", ");
  await tell(
    character,
    env.port.localize(`${T}.stopped`, {
      turn: String(entry.turn),
      name: character.name,
    }),
    [
      env.port.localize(`${T}.stoppedDone`, { steps: steps(error.done) }),
      env.port.localize(`${T}.stoppedAt`, { step: steps([error.failed]) }),
    ],
    {
      ...env,
      recipients: () =>
        env.recipients(character).filter((id) => !env.port.isPlayer(id)),
    },
  );
  return refused("failed");
}

/**
 * The request's work, in the character's queue on the active GM's
 * client: checked again, then written, all or nothing.
 */
export async function revertTurn(
  character: ActorDocument,
  raw: unknown,
  env: UndoEnv,
): Promise<GmAnswer> {
  const turn = askedTurn(raw);
  if (turn === null) return refused("malformed");
  const bastion = findBastionActor(character, env.port);
  const checked = bastion ? check(character, bastion, env) : undefined;
  if (!bastion || !checked?.entry.undo) return refused("missing");
  const { entry } = checked;
  if (turn !== undefined && turn !== entry.turn) return refused("stale");
  if (env.gm.get(bastion.id).turn !== entry.undo?.turn) return refused("stale");
  if (checked.state === "busy") return refused("busy");
  if (checked.state === "blocked" || !checked.plan)
    return {
      ok: true,
      value: {
        result: "changed",
        blockers: checked.blockers.map((l) => lineText(l, "block", env)),
      },
    };
  try {
    await applyUndo(character, bastion, checked.plan, entry.turn, env);
  } catch (error: unknown) {
    if (error instanceof UndoStopped)
      return stopped(character, bastion, entry, error, env);
    throw error;
  }
  env.forget?.(character.uuid);
  const title = env.port.localize(`${T}.done`, {
    turn: String(entry.turn),
    name: character.name,
  });
  const lines = ownersLines(checked.lines, entry);
  await tell(
    character,
    title,
    lines.map((l) => lineText(l, "line", env)),
    env,
  );
  return { ok: true, value: { result: "reverted", turn: entry.turn } };
}
