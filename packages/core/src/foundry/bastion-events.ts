import { MODULE_ID } from "../constants.ts";
import { createEntry } from "../domain/ledger.ts";
import {
  eventForResult,
  eventForRoll,
  guestFor,
  treasureFor,
  type EventKind,
} from "../domain/events.ts";
import { applyAttack, specialFacilities } from "./attack.ts";
import { ensureGeneralContainer, findBastionActor } from "./bastion-actor.ts";
import { FLAG, readGuests } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import type { ModuleSettings } from "./settings.ts";
import type { ActorDocument } from "./types.ts";

export interface EventDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  /** Whether the GM marked the bastion completely walled. */
  readonly walled?: (bastion: ActorDocument) => boolean;
  /** After an attack's card: visiting casters leave (docs/PLAN.md 8.6). */
  readonly onAttack?: (
    character: ActorDocument,
    bastion: ActorDocument,
  ) => Promise<void>;
  readonly onError?: (error: unknown) => void;
}

interface Drawn {
  readonly roll: { readonly total: number };
  readonly results: readonly { readonly id: string }[];
}

interface DrawableTable {
  draw(options: object): Promise<Drawn>;
}

const T = `${MODULE_ID}.events`;

/**
 * Draws from the configured table when it is a RollTable whose result the
 * module knows (the DMG's ids); anything else, or a failed draw, falls
 * back to the module's own d100, so an event is never lost.
 */
async function drawEvent(deps: EventDeps): Promise<EventKind> {
  const uuid = deps.settings().eventTable;
  try {
    const found = uuid ? await deps.port.fromUuid(uuid) : null;
    const table = found as
      (Partial<DrawableTable> & { documentName?: unknown }) | null;
    if (
      table?.documentName === "RollTable" &&
      typeof table.draw === "function"
    ) {
      const drawn = await table.draw({ displayChat: true });
      const kind = eventForResult(drawn.results[0]?.id ?? "");
      if (kind) return kind;
    }
  } catch (error: unknown) {
    deps.onError?.(error);
  }
  return eventForRoll((await deps.port.roll("1d100")).total);
}

async function addGold(bastion: ActorDocument, gold: number): Promise<void> {
  const gp = bastion.system.currency?.gp ?? 0;
  await bastion.update({ "system.currency.gp": gp + gold });
}

async function goldEvent(
  bastion: ActorDocument,
  key: string,
  deps: EventDeps,
  extra = {},
): Promise<string[]> {
  const gold = (await deps.port.roll("1d6 * 100")).total;
  await addGold(bastion, gold);
  return [deps.port.localize(`${T}.${key}`, { gold: String(gold), ...extra })];
}

async function guestEvent(
  bastion: ActorDocument,
  deps: EventDeps,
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
  deps: EventDeps,
): Promise<string[]> {
  const treasure = treasureFor((await deps.port.roll("1d100")).total);
  if (treasure.kind === "magic")
    return [
      deps.port.localize(`${T}.treasure.magic`, { rarity: treasure.rarity }),
    ];
  const general = await ensureGeneralContainer(bastion, deps.port);
  const name = deps.port.localize(`${T}.treasure.artName`, {
    gold: String(treasure.valueGp),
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
    deps.port.localize(`${T}.treasure.art`, { gold: String(treasure.valueGp) }),
  ];
}

async function refugeesEvent(
  bastion: ActorDocument,
  deps: EventDeps,
): Promise<string[]> {
  const count = (await deps.port.roll("2d4")).total;
  return goldEvent(bastion, "refugees", deps, { count: String(count) });
}

async function lostHirelings(
  character: ActorDocument,
  deps: EventDeps,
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

interface Applied {
  readonly lines: readonly string[];
  /** A ledger entry the event card offers to pay (a bribe). */
  readonly ledgerId?: string;
}

/** A bribe the owner may pay, as a ledger entry the event card offers. */
async function criminalHireling(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: EventDeps,
): Promise<Applied> {
  const facilities = specialFacilities(character);
  const facility = facilities[deps.port.randomIndex(facilities.length)];
  if (!facility) return { lines: [deps.port.localize(`${T}.criminal.none`)] };
  const bribe = (await deps.port.roll("1d6 * 100")).total;
  const entry = createEntry({
    id: deps.port.randomId(),
    facilityId: facility.id,
    source: "bribe",
    amountGp: bribe,
    status: "awaiting",
    createdAt: deps.port.worldTime(),
  });
  await bastion.setFlag(MODULE_ID, `${FLAG.ledger}.${entry.id}`, entry);
  return {
    lines: [
      deps.port.localize(`${T}.criminal.bribe`, {
        facility: facility.name,
        gold: String(bribe),
      }),
    ],
    ledgerId: entry.id,
  };
}

async function eventLines(
  kind: EventKind,
  character: ActorDocument,
  bastion: ActorDocument,
  deps: EventDeps,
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

function applyEvent(
  kind: EventKind,
  character: ActorDocument,
  bastion: ActorDocument,
  deps: EventDeps,
): Promise<Applied> {
  if (kind === "criminal-hireling")
    return criminalHireling(character, bastion, deps);
  return eventLines(kind, character, bastion, deps).then((lines) => ({
    lines,
  }));
}

function eventCardData(
  character: ActorDocument,
  kind: EventKind,
  applied: Applied,
  deps: EventDeps,
): object {
  const title = deps.port.localize(`${T}.names.${kind}`);
  const body = applied.lines
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
  return {
    speaker: { actor: character.id, alias: character.name },
    content: `<div class="immersive-bastions-card"><h3>${escapeHtml(title)}</h3>${body}</div>`,
    flags: {
      [MODULE_ID]: {
        [FLAG.card]: "event",
        event: kind,
        actorUuid: character.uuid,
        ...(applied.ledgerId ? { [FLAG.ledgerId]: applied.ledgerId } : {}),
      },
    },
  };
}

/**
 * Rolls the character's Bastion Events and applies what the module can:
 * attacks, lost hirelings, gold from visitors, refugees and guests,
 * treasure, a criminal hireling's bribe. Events that need the owner's
 * choice get a note. Runs on the active GM's client.
 */
export async function rollBastionEvent(
  character: ActorDocument,
  deps: EventDeps,
): Promise<EventKind | undefined> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return undefined;
  const kind = await drawEvent(deps);
  const applied = await applyEvent(kind, character, bastion, deps);
  await deps.port.createChatMessage(
    eventCardData(character, kind, applied, deps),
  );
  if (kind === "attack") await deps.onAttack?.(character, bastion);
  return kind;
}
