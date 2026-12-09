import { oneMoreCharge } from "../domain/forge-charge.ts";
import { ARTIFICERS_FORGE, roomKind } from "../domain/room-kind.ts";
import { restAtBastion } from "../domain/rest-rooms.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { isMagicDoc } from "./candidate.ts";
import type { HookBus } from "./completions.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { FoundryPort } from "./port.ts";
import { readDialogChoice, usableRooms } from "./rest-dialog.ts";
import { presenceOf } from "./turn-engine.ts";
import { itemsOf, type ActorDocument } from "./types.ts";

/**
 * The Artificer's Forge's extra charge (docs/PLAN-KHORVAIRE-ROOMS.md
 * 4.1), on the resting client: dnd5e's `preRestCompleted` comes after the
 * rest worked out its recoveries and before it writes them. For the
 * owner of a usable Forge resting at the bastion, each magic item the
 * rest recharged gets one more charge. Only the owner's own items: a
 * party member's rest there isn't the module's; dawn and day charges
 * dnd5e recovers at sunrise or midnight, outside a rest, get none.
 */
export interface ForgeChargeDeps {
  readonly hooks: HookBus;
  readonly port: FoundryPort;
  readonly gmState: GmStateStore;
  readonly isOwner: (actor: ActorDocument) => boolean;
}

/** The items given one more charge in a rest, by dnd5e's rest result. */
export type ChargedOf = (result: unknown) => readonly string[];

interface RestResult {
  updateItems?: unknown;
}

interface Uses {
  readonly uses?: { readonly spent?: unknown };
}

function forgeRest(
  actor: ActorDocument,
  config: unknown,
  deps: ForgeChargeDeps,
): boolean {
  if (actor.type !== "character" || !deps.isOwner(actor)) return false;
  if (!usableRooms(actor).some((r) => roomKind(r) === ARTIFICERS_FORGE))
    return false;
  const bastion = findBastionActor(actor, deps.port);
  if (!bastion) return false;
  const box = readDialogChoice(config).atBastion;
  return restAtBastion(box, presenceOf(bastion, { gm: deps.gmState }));
}

/** The spent uses of each of the actor's magic items, before the rest. */
function spentBefore(actor: ActorDocument): ReadonlyMap<string, number> {
  return new Map(
    itemsOf(actor)
      .filter(isMagicDoc)
      .map((item) => [item.id, Number((item.system as Uses).uses?.spent)]),
  );
}

export function installForgeCharge(deps: ForgeChargeDeps): ChargedOf {
  const given = new WeakMap<object, readonly string[]>();
  deps.hooks.on(
    "dnd5e.preRestCompleted",
    (actor: ActorDocument | null, result: unknown, config: unknown) => {
      const rest = result as RestResult | null;
      if (!actor || !rest || !Array.isArray(rest.updateItems)) return;
      if (!forgeRest(actor, config, deps)) return;
      const extra = oneMoreCharge(rest.updateItems, spentBefore(actor));
      if (extra.ids.length === 0) return;
      // dnd5e hands this hook its rest result to amend, and writes the
      // item updates after it: the module's one change to that object, a
      // new list in place of dnd5e's.
      rest.updateItems = extra.updates;
      given.set(rest, extra.ids);
    },
  );
  // A WeakMap answers undefined for anything that isn't an object.
  return (result) => given.get(result as object) ?? [];
}
