import { MODULE_ID } from "../constants.ts";
import type { Presence } from "../domain/turn-mode.ts";
import { isTransportRefusal, refusalText } from "./gm-refusal.ts";
import type { GmAction } from "./gm-handlers.ts";
import { ownedBy } from "./gm-owned.ts";
import { refused } from "./gm-request.ts";
import { liveConfirm } from "./live-env.ts";
import {
  maintain,
  setPresence,
  takeBackTurn,
  type MaintainOutcome,
  type TurnDeps,
} from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Maintain and presence on the GM's client: players are Observers of the
 * bastion actor that keeps the turn record and presence, so they ask.
 */
export const MAINTAIN_ACTION = "maintain";
export const PRESENCE_ACTION = "presence";

export type TurnActionDeps = TurnDeps & {
  readonly userOwns: (userId: string, actor: ActorDocument) => boolean;
};

const PRESENCE_KEYS = ["away", "canCommunicate", "outOfCommission"] as const;

/** Only true or false for the keys presence has. */
function readPatch(raw: unknown): Partial<Presence> | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const entries = Object.entries(raw);
  const fine = entries.every(
    ([key, value]) =>
      (PRESENCE_KEYS as readonly string[]).includes(key) &&
      typeof value === "boolean",
  );
  return fine ? Object.fromEntries(entries) : undefined;
}

export function maintainAction(deps: TurnActionDeps): GmAction {
  return (raw, caller) => {
    const owned = ownedBy(
      (raw as { characterUuid?: unknown } | null)?.characterUuid,
      caller,
      deps,
    );
    if (!("character" in owned)) return owned;
    // `back`: "Give orders instead" takes an open Maintain back.
    const run =
      (raw as { back?: unknown }).back === true ? takeBackTurn : maintain;
    return {
      key: owned.character.uuid,
      run: async () => ({
        ok: true,
        value: await run(owned.character, { ...deps, canManage: () => true }),
      }),
    };
  };
}

export function presenceAction(deps: TurnActionDeps): GmAction {
  return (raw, caller) => {
    const record = raw as { characterUuid?: unknown; patch?: unknown } | null;
    const patch = readPatch(record?.patch);
    if (!patch) return refused("malformed");
    const owned = ownedBy(record?.characterUuid, caller, deps);
    if (!("character" in owned)) return owned;
    return {
      key: owned.character.uuid,
      run: async () => ({
        ok: true,
        value: await setPresence(owned.character, patch, {
          ...deps,
          isGM: () => caller.isGM,
          canManage: () => true,
        }),
      }),
    };
  };
}

/** Asks the GM's client to issue Maintain: its outcome, or a refusal code. */
export async function askMaintain(
  character: ActorDocument,
  deps: Pick<TurnDeps, "askGm">,
): Promise<MaintainOutcome | (string & {})> {
  const answer = await deps.askGm(MAINTAIN_ACTION, {
    characterUuid: character.uuid,
  });
  if (!answer.ok) return answer.code;
  return typeof answer.value === "string" ? answer.value : "failed";
}

/** Asks for Maintain and tells the user how it went. */
export async function maintainAndTell(
  character: ActorDocument,
  deps: Pick<TurnDeps, "askGm" | "port" | "settings"> & {
    readonly confirm?: (title: string, text: string) => Promise<boolean>;
  },
): Promise<void> {
  const l = (key: string) =>
    deps.port.localize(`${MODULE_ID}.turns.maintain.${key}`);
  // Off, Maintain can't be taken back, so it asks first.
  const ask = deps.confirm ?? liveConfirm;
  if (!deps.settings().changeOrders && !(await ask(l("ask"), l("asked"))))
    return;
  const outcome = await askMaintain(character, deps);
  deps.port.notify(
    "info",
    isTransportRefusal(outcome)
      ? refusalText(outcome, deps.port)
      : deps.port.localize(`${MODULE_ID}.turns.maintain.${outcome}`),
  );
}

/** Asks the GM's client to change where the owner is; true when it did. */
export async function askPresence(
  character: ActorDocument,
  patch: Partial<Presence>,
  deps: Pick<TurnDeps, "askGm">,
): Promise<boolean> {
  const answer = await deps.askGm(PRESENCE_ACTION, {
    characterUuid: character.uuid,
    patch,
  });
  return answer.ok && answer.value === true;
}
