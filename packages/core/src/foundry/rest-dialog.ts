import { MODULE_ID } from "../constants.ts";
import type { RestKind } from "../domain/rest-benefits.ts";
import {
  hasRestBenefit,
  readRestMarks,
  SACRISTY,
} from "../domain/rest-rooms.ts";
import { spentLevels } from "../domain/spell-slots.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import { flag, FLAG, readPresence } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import {
  isFacility,
  type ActorDocument,
  type FacilityItem,
  itemsOf,
} from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * dnd5e's rest dialogs, for the owner of a bastion with a rest benefit
 * (docs/PLAN.md 8.6, M6 part 3, the owner's choices 3 and 4): a "Rested at
 * the bastion" box, ticked when the owner is at the bastion, and on a
 * short rest the Sacristy's spell level, the highest by default. dnd5e
 * merges the dialog's fields into the rest's config, where the rest hook
 * reads them; the player's choice survives the dialog's redraws.
 */
export interface RestDialogView {
  readonly atBastion: boolean;
  /** Spell levels the Sacristy can give back; empty hides the list. */
  readonly slots: readonly number[];
}

export interface DialogChoice {
  readonly atBastion: boolean | null;
  readonly slot: number | null;
}

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.rests.dialog`;
const BOX = `${MODULE_ID}.atBastion`;
const SLOT = `${MODULE_ID}.slot`;
const MAX_SLOT = 5;

const usable = (room: FacilityItem): boolean =>
  room.system.building?.built !== false && !room.system.disabled;

export function usableRooms(actor: ActorDocument): readonly FacilityItem[] {
  return itemsOf(actor).flatMap((item) =>
    isFacility(item) && usable(item) ? [item] : [],
  );
}

function spentOf(actor: ActorDocument): readonly number[] {
  const spells = (
    actor.system as {
      spells?: Record<string, { value?: unknown; max?: unknown }>;
    }
  ).spells;
  return spentLevels(
    Array.from({ length: MAX_SLOT }, (_, i) => {
      const slot = spells?.[`spell${String(i + 1)}`];
      return {
        level: i + 1,
        value: Number(slot?.value),
        max: Number(slot?.max),
      };
    }),
  );
}

/** What the dialog offers the character; undefined for nothing. */
export function restDialogView(
  actor: ActorDocument,
  kind: RestKind,
  port: FoundryPort,
): RestDialogView | undefined {
  if (actor.type !== "character") return undefined;
  const rooms = usableRooms(actor);
  if (!hasRestBenefit(rooms.map((r) => roomKind(r)))) return undefined;
  const bastion = findBastionActor(actor, port);
  if (!bastion) return undefined;
  const sacristy =
    kind === "short" &&
    rooms.some((r) => roomKind(r) === SACRISTY) &&
    !readRestMarks(flag(bastion, FLAG.restMarks)).sacristy;
  return {
    atBastion: !readPresence(bastion).away,
    slots: sacristy ? spentOf(actor) : [],
  };
}

/** The fieldset; `pick` is the level to choose, else the highest. */
export function restFieldsetHtml(
  view: RestDialogView,
  l: Localize,
  pick?: number,
): string {
  const chosen =
    pick !== undefined && view.slots.includes(pick)
      ? pick
      : Math.max(0, ...view.slots);
  const options = view.slots
    .map(
      (level) =>
        `<option value="${String(level)}"${level === chosen ? " selected" : ""}>${escapeHtml(l(`${T}.level`, { level: String(level) }))}</option>`,
    )
    .join("");
  const list =
    view.slots.length > 0
      ? `<div class="form-group"><label for="${MODULE_ID}-rest-slot">${escapeHtml(l(`${T}.slot`))}</label><div class="form-fields"><select id="${MODULE_ID}-rest-slot" name="${SLOT}">${options}</select></div></div>`
      : "";
  return [
    `<fieldset class="${MODULE_ID}-rest">`,
    `<legend>${escapeHtml(l(`${T}.legend`))}</legend>`,
    `<div class="form-group"><label class="checkbox"><input type="checkbox" name="${BOX}"${view.atBastion ? " checked" : ""}> ${escapeHtml(l(`${T}.atBastion`))}</label>`,
    `<p class="hint">${escapeHtml(l(`${T}.hint`))}</p></div>`,
    list,
    `</fieldset>`,
  ].join("");
}

const isSlot = (value: number): boolean =>
  Number.isInteger(value) && value >= 1 && value <= MAX_SLOT;

/** The box and the slot as dnd5e put them in the rest's config. */
export function readDialogChoice(config: unknown): DialogChoice {
  const own = (config as Record<string, unknown> | null | undefined)?.[
    MODULE_ID
  ] as { atBastion?: unknown; slot?: unknown } | undefined;
  const slot = Number(own?.slot);
  return {
    atBastion: typeof own?.atBastion === "boolean" ? own.atBastion : null,
    slot: own?.slot !== undefined && isSlot(slot) ? slot : null,
  };
}

interface DialogApp {
  readonly actor?: ActorDocument;
  readonly config?: { readonly type?: unknown };
}

interface DialogElement {
  querySelector(selector: string): {
    insertAdjacentHTML(where: string, html: string): void;
  } | null;
  addEventListener(
    name: string,
    fn: (event: { readonly target: unknown }) => void,
  ): void;
}

interface Chosen {
  atBastion?: boolean;
  slot?: number;
}

function remember(chosen: Chosen, target: unknown): void {
  const t = target as {
    name?: string;
    checked?: boolean;
    value?: string;
  } | null;
  if (t?.name === BOX) chosen.atBastion = t.checked === true;
  if (t?.name === SLOT) chosen.slot = Number(t.value);
}

export function installRestDialog(deps: {
  readonly hooks: HookBus;
  readonly port: FoundryPort;
}): void {
  const choices = new WeakMap<object, Chosen>();
  const l: Localize = (key, data) => deps.port.localize(key, data);
  deps.hooks.on("renderBaseRestDialog", (app: DialogApp, element: unknown) => {
    const kind = app.config?.type === "short" ? "short" : "long";
    const view = app.actor && restDialogView(app.actor, kind, deps.port);
    const root = element as DialogElement | null;
    const section = root?.querySelector("section.flexcol");
    if (!view || !root || !section) return;
    let chosen = choices.get(app);
    if (!chosen) {
      // The window's element outlives its redraws: one listener per window.
      const own: Chosen = {};
      chosen = own;
      choices.set(app, own);
      root.addEventListener("change", (event) => {
        remember(own, event.target);
      });
    }
    const shown = { ...view, atBastion: chosen.atBastion ?? view.atBastion };
    section.insertAdjacentHTML(
      "beforeend",
      restFieldsetHtml(shown, l, chosen.slot),
    );
  });
}
