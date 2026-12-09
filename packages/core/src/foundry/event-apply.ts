import { MODULE_ID } from "../constants.ts";
import { guestFor, treasureFor, type EventKind } from "../domain/events.ts";
import { applyAttack } from "./attack.ts";
import { ensureGeneralContainer } from "./bastion-actor.ts";
import { specialFacilities } from "./defenders.ts";
import { FLAG, readGuests } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument } from "./types.ts";
import { goldText } from "./html.ts";

/**
 * The Bastion Events the module applies on its own (docs/PLAN.md 8.7):
 * attacks, lost hirelings, gold from visitors and refugees, guests and
 * treasure. Each returns the lines for its card.
 */
export interface ApplyDeps {
  readonly port: FoundryPort;
  /** Whether the GM marked the bastion completely walled. */
  readonly walled?: (bastion: ActorDocument) => boolean;
}

const T = `${MODULE_ID}.events`;

async function addGold(bastion: ActorDocument, gold: number): Promise<void> {
  const gp = bastion.system.currency?.gp ?? 0;
  await bastion.update({ "system.currency.gp": gp + gold });
}

async function goldEvent(
  bastion: ActorDocument,
  key: string,
  deps: ApplyDeps,
  extra = {},
): Promise<string[]> {
  const gold = (await deps.port.roll("1d6 * 100")).total;
  await addGold(bastion, gold);
  return [
    deps.port.localize(`${T}.${key}`, { gold: goldText(gold), ...extra }),
  ];
}

async function guestEvent(
  bastion: ActorDocument,
  deps: ApplyDeps,
): Promise<string[]> {
  const guest = guestFor((await deps.port.roll("1d4")).total);
  const guests = readGuests(bastion);
  if (guest === "sanctuary") return goldEvent(bastion, "guest.sanctuary", deps);
  if (guest === "mercenary")
    await bastion.setFlag(MODULE_ID, FLAG.guests, {
      ...guests,
      mercenaries: guests.mercenaries + 1,
    });
  if (guest === "monster")
    await bastion.setFlag(MODULE_ID, FLAG.guests, { ...guests, monster: true });
  return [deps.port.localize(`${T}.guest.${guest}`)];
}

async function treasureEvent(
  bastion: ActorDocument,
  deps: ApplyDeps,
): Promise<string[]> {
  const treasure = treasureFor((await deps.port.roll("1d100")).total);
  if (treasure.kind === "magic")
    return [
      deps.port.localize(`${T}.treasure.magic`, { rarity: treasure.rarity }),
    ];
  const general = await ensureGeneralContainer(bastion, deps.port);
  const name = deps.port.localize(`${T}.treasure.artName`, {
    gold: goldText(treasure.valueGp),
  });
  await bastion.createEmbeddedDocuments("Item", [
    {
      name,
      type: "loot",
      system: {
        container: general.id,
        price: { value: treasure.valueGp, denomination: "gp" },
      },
    },
  ]);
  return [
    deps.port.localize(`${T}.treasure.art`, {
      gold: goldText(treasure.valueGp),
    }),
  ];
}

async function refugeesEvent(
  bastion: ActorDocument,
  deps: ApplyDeps,
): Promise<string[]> {
  const count = (await deps.port.roll("2d4")).total;
  return goldEvent(bastion, "refugees", deps, { count: String(count) });
}

async function lostHirelings(
  character: ActorDocument,
  deps: ApplyDeps,
): Promise<string[]> {
  const open = specialFacilities(character).filter((f) => !f.system.disabled);
  const target = open[deps.port.randomIndex(open.length)];
  if (!target) return [deps.port.localize(`${T}.lostHirelings.none`)];
  await target.update({ "system.disabled": true });
  return [
    deps.port.localize(`${T}.lostHirelings.facility`, {
      facility: target.name,
    }),
  ];
}

/** The lines of an event that needs nobody's answer. */
export async function plainEventLines(
  kind: EventKind,
  character: ActorDocument,
  bastion: ActorDocument,
  deps: ApplyDeps,
): Promise<readonly string[]> {
  switch (kind) {
    case "attack":
      return applyAttack(
        character,
        bastion,
        deps.port,
        deps.walled?.(bastion) ?? false,
      );
    case "lost-hirelings":
      return lostHirelings(character, deps);
    case "friendly-visitors":
      return goldEvent(bastion, "friendlyVisitors", deps);
    case "refugees":
      return refugeesEvent(bastion, deps);
    case "guest":
      return guestEvent(bastion, deps);
    case "treasure":
      return treasureEvent(bastion, deps);
    default:
      return [deps.port.localize(`${T}.notes.${kind}`)];
  }
}
