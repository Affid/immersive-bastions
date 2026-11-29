import { MODULE_ID } from "../constants.ts";
import type { DefenderPick } from "../domain/choice-answer.ts";
import { SCROLL_LEVELS } from "../domain/discovery.ts";
import type { EventChoice } from "../domain/event-choices.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { ChoiceDeps, EventAsk } from "./choice-buttons.ts";
import { defenderSlots, specialFacilities } from "./defenders.ts";
import { EVENT_ANSWER_ACTION } from "./event-wiring.ts";
import { readGuests } from "./flags.ts";
import type { GmAnswer } from "./gm-request.ts";
import { escapeHtml } from "./html.ts";
import { liveBrowseActor, liveConfirm } from "./live-env.ts";
import type { FoundryPort } from "./port.ts";
import { liveTicks } from "./live-ticks.ts";
import { loadedActor, type ActorDocument } from "./types.ts";

/**
 * The dialogs of event choices (docs/PLAN.md 8.7), in a chunk loaded on
 * the first click: the defenders to tick for a Request for Aid, and dnd5e's
 * Compendium Browser for a Magical Discovery. The GM's client checks
 * everything again.
 */
export interface AskDialogs {
  /** dnd5e's Compendium Browser in selection mode: one uuid, or null. */
  readonly browseItem: (options: object) => Promise<string | null>;
  readonly confirm: (title: string, text: string) => Promise<boolean>;
  /** A dialog of checkboxes: the values ticked, or null when closed. */
  readonly ticks: (
    title: string,
    content: string,
    ok: string,
  ) => Promise<readonly string[] | null>;
}

type AskDeps = ChoiceDeps & AskDialogs;

const T = `${MODULE_ID}.events`;
const MERCENARY = "merc";

/** Locked to Uncommon potions; the Mundane box is locked out too. */
export function potionFilters(): object {
  return {
    filters: {
      locked: {
        documentClass: "Item",
        types: new Set(["consumable"]),
        exclusive: true,
        additional: {
          type: { potion: 1 },
          rarity: { uncommon: 1, _blank: -1 },
        },
      },
    },
  };
}

/** Locked to spells whose scrolls are Uncommon. */
export function scrollFilters(): object {
  return {
    filters: {
      locked: {
        documentClass: "Item",
        types: new Set(["spell"]),
        exclusive: true,
        additional: {
          level: { min: SCROLL_LEVELS.min, max: SCROLL_LEVELS.max },
        },
      },
    },
  };
}

export interface DefenderRow {
  /** `facilityId|index|actorUuid` for a room's slot, `merc` for a guest. */
  readonly value: string;
  readonly label: string;
}

/** One row per defender, as attacks count them, then guest mercenaries. */
export function defenderRows(
  character: ActorDocument,
  port: FoundryPort,
): readonly DefenderRow[] {
  const slots = defenderSlots(specialFacilities(character), port);
  const rooms = slots.map(({ facility, index }) => {
    const uuid = facility.system.defenders?.value[index] ?? "";
    const name =
      loadedActor(port.fromUuidSync(uuid))?.name ??
      port.localize(`${T}.aid.defender`);
    return {
      value: `${facility.id}|${String(index)}|${uuid}`,
      label: `${facility.name}: ${name} (${String(index + 1)})`,
    };
  });
  const bastion = findBastionActor(character, port);
  const count = bastion ? readGuests(bastion).mercenaries : 0;
  const guests = Array.from({ length: count }, (_, i) => ({
    value: MERCENARY,
    label: `${port.localize(`${T}.aid.mercenary`)} (${String(i + 1)})`,
  }));
  return [...rooms, ...guests];
}

function rowsHtml(rows: readonly DefenderRow[], port: FoundryPort): string {
  const items = rows
    .map(
      (row) =>
        `<label class="ib-tick"><input type="checkbox" name="defender" value="${escapeHtml(row.value)}"> ${escapeHtml(row.label)}</label>`,
    )
    .join("");
  const legend = escapeHtml(port.localize(`${T}.aid.pick`));
  return `<fieldset class="ib-ticks"><legend>${legend}</legend>${items}</fieldset>`;
}

function readPick(value: string): DefenderPick | undefined {
  const [facilityId, index, actorUuid] = value.split("|");
  const at = Number(index);
  return facilityId && actorUuid && Number.isInteger(at)
    ? { facilityId, index: at, actorUuid }
    : undefined;
}

function answer(
  character: ActorDocument,
  choice: EventChoice,
  reply: object,
  deps: AskDeps,
): Promise<GmAnswer> {
  return deps.askGm(EVENT_ANSWER_ACTION, {
    characterUuid: character.uuid,
    choiceId: choice.id,
    answer: reply,
  });
}

async function sendDefenders(
  character: ActorDocument,
  choice: EventChoice,
  deps: AskDeps,
): Promise<GmAnswer | undefined> {
  const { port } = deps;
  const rows = defenderRows(character, port);
  if (rows.length === 0) {
    port.notify("warn", port.localize(`${T}.aid.noneLeft`));
    return undefined;
  }
  const ticked = await deps.ticks(
    port.localize(`${T}.names.request-for-aid`),
    rowsHtml(rows, port),
    port.localize(`${T}.buttons.send`),
  );
  if (!ticked) return undefined;
  const picks = ticked.flatMap((v) => readPick(v) ?? []);
  const mercenaries = ticked.filter((v) => v === MERCENARY).length;
  if (picks.length + mercenaries === 0) {
    port.notify("warn", port.localize(`${T}.aid.pickOne`));
    return undefined;
  }
  return answer(character, choice, { how: "send", picks, mercenaries }, deps);
}

async function pick(
  character: ActorDocument,
  choice: EventChoice,
  how: "potion" | "scroll",
  deps: AskDeps,
): Promise<GmAnswer | undefined> {
  const { port } = deps;
  const filters = how === "potion" ? potionFilters() : scrollFilters();
  const uuid = await deps.browseItem(filters);
  if (!uuid) return undefined;
  const item = (await port.fromUuid(uuid)) as { name?: unknown } | null;
  const name = typeof item?.name === "string" ? item.name : "";
  const text = port.localize(`${T}.discovery.confirm.${how}`, { item: name });
  const title = port.localize(`${T}.names.magical-discovery`);
  if (!(await deps.confirm(title, text))) return undefined;
  const reply =
    how === "potion" ? { how, itemUuid: uuid } : { how, spellUuid: uuid };
  return answer(character, choice, reply, deps);
}

/** Choices with a dialog open on this client: a second click waits. */
const asking = new Set<string>();

function once(
  run: (
    c: ActorDocument,
    ch: EventChoice,
    d: AskDeps,
  ) => Promise<GmAnswer | undefined>,
  dialogs: AskDialogs,
): EventAsk[keyof EventAsk] {
  return async (character, choice, deps) => {
    if (asking.has(choice.id)) return undefined;
    asking.add(choice.id);
    try {
      return await run(character, choice, { ...deps, ...dialogs });
    } finally {
      asking.delete(choice.id);
    }
  };
}

/** The dialogs with their live parts, for the chunk's root. */
export function eventAskWith(dialogs: AskDialogs): EventAsk {
  return Object.freeze({
    sendDefenders: once(sendDefenders, dialogs),
    pickPotion: once((c, ch, d) => pick(c, ch, "potion", d), dialogs),
    pickScroll: once((c, ch, d) => pick(c, ch, "scroll", d), dialogs),
  });
}

export const eventAsk: EventAsk = eventAskWith({
  browseItem: liveBrowseActor,
  confirm: liveConfirm,
  ticks: liveTicks,
});
