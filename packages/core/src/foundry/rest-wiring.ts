import { MODULE_ID } from "../constants.ts";
import { hasRestBenefit } from "../domain/rest-rooms.ts";
import { tellOutcome } from "./chat.ts";
import type { HookBus } from "./completions.ts";
import { FLAG } from "./flags.ts";
import { installForgeCharge } from "./forge-charge.ts";
import type { Caller, GmAction } from "./gm-handlers.ts";
import type { LoadServices } from "./gm-services-load.ts";
import { ownedBy } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { FoundryPort } from "./port.ts";
import { readDialogChoice } from "./rest-dialog.ts";
import type { SettingsStore } from "./settings.ts";
import { isFacility, type ActorDocument, itemsOf } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * Rests and the bastion (docs/PLAN.md 8.6, M6 part 3, the owner's choice
 * 1): dnd5e's `restCompleted` fires only on the resting client, which
 * asks the active GM's client through one request, `restAction`, with the
 * rest dialog's box and slot. Only characters with something to gain ask:
 * the owner of a bastion with a rest benefit, or a character with a rite
 * on it. The GM's client checks the caller here; the GM's chunk does the
 * rest in the character's queue.
 */
export const REST_ACTION = "restAction";

export interface RestHookDeps {
  readonly hooks: HookBus;
  readonly port: FoundryPort;
  readonly gmState: GmStateStore;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly isOwner: (actor: ActorDocument) => boolean;
  readonly onError: (error: unknown) => void;
}

interface FlaggedEffect {
  getFlag(scope: string, key: string): unknown;
}

function hasRite(actor: ActorDocument): boolean {
  const effects = (actor as { effects?: Iterable<FlaggedEffect> }).effects;
  return [...(effects ?? [])].some(
    (effect) => effect.getFlag(MODULE_ID, FLAG.rite) !== undefined,
  );
}

function hasBastionBenefit(actor: ActorDocument): boolean {
  if (actor.getFlag(MODULE_ID, FLAG.bastionActor) === undefined) return false;
  const subtypes = itemsOf(actor).flatMap((item) =>
    isFacility(item) ? [roomKind(item)] : [],
  );
  return hasRestBenefit(subtypes);
}

function tellRest(answer: GmAnswer, port: FoundryPort): void {
  if (answer.ok) return;
  if (answer.code === "no-gm")
    port.notify("warn", port.localize(`${MODULE_ID}.rests.noGm`));
  else tellOutcome(answer, `${MODULE_ID}.rests.outcome`, port);
}

export function installRestHook(deps: RestHookDeps): void {
  // The Artificer's Forge's extra charge, named on the rest's card.
  const chargedOf = installForgeCharge(deps);
  deps.hooks.on(
    "dnd5e.restCompleted",
    (actor: ActorDocument | null, result: unknown, config: unknown) => {
      if (actor?.type !== "character" || !deps.isOwner(actor)) return;
      if (!hasBastionBenefit(actor) && !hasRite(actor)) return;
      const choice = readDialogChoice(config);
      const type = (result as { type?: unknown } | null)?.type;
      const charged = chargedOf(result);
      deps
        .askGm(REST_ACTION, {
          characterUuid: actor.uuid,
          action: "rest",
          kind: type === "short" ? "short" : "long",
          atBastion: choice.atBastion,
          slot: choice.slot,
          ...(charged.length > 0 ? { charged } : {}),
        })
        .then((answer) => {
          tellRest(answer, deps.port);
        })
        .catch(deps.onError);
    },
  );
}

export interface RestEnv {
  readonly port: FoundryPort;
  readonly services: LoadServices;
  readonly recipients: (character: ActorDocument) => readonly string[];
  readonly gmState: GmStateStore;
  readonly settings: SettingsStore;
  readonly userOwns: (userId: string, actor: ActorDocument) => boolean;
}

const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;

function restingCharacter(
  uuid: unknown,
  caller: Caller,
  env: RestEnv,
): ActorDocument | GmAnswer {
  if (typeof uuid !== "string" || !ACTOR_UUID.test(uuid))
    return refused("malformed");
  const character = env.port.fromUuidSync(uuid) as ActorDocument | undefined;
  if (character?.type !== "character") return refused("missing");
  if (!caller.isGM && !env.userOwns(caller.id, character))
    return refused("forbidden");
  return character;
}

/** An answer to the Observatory's or Theater's choice, by an owner or a GM. */
function choiceAnswer(raw: unknown, caller: Caller, env: RestEnv) {
  const p = raw as { characterUuid?: unknown } | null;
  const owned = ownedBy(p?.characterUuid, caller, env);
  if (!("character" in owned)) return owned;
  return {
    key: owned.character.uuid,
    run: async () =>
      (await env.services()).answerRestChoice(owned, raw, caller, {
        port: env.port,
        recipients: env.recipients,
        settings: env.settings,
      }),
  };
}

/**
 * The request: a rest, by an owner of the resting character or a GM; or
 * an answer to the Observatory's or Theater's choice (M6 part 3).
 */
export function restAction(env: RestEnv): GmAction {
  return (raw, caller) => {
    const p = raw as { characterUuid?: unknown; action?: unknown } | null;
    if (p?.action === "gift" || p?.action === "theater")
      return choiceAnswer(raw, caller, env);
    if (p?.action !== "rest") return refused("malformed");
    const character = restingCharacter(p.characterUuid, caller, env);
    if ("ok" in character) return character;
    return {
      key: character.uuid,
      run: async () =>
        (await env.services()).answerRest(character, raw, caller, {
          port: env.port,
          recipients: env.recipients,
          gm: env.gmState,
          settings: env.settings,
        }),
    };
  };
}
