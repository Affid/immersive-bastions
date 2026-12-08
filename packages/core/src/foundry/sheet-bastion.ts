import { focusedKey, refocus } from "./focus-keep.ts";
import { maintainConfirmed, type Confirm } from "./maintain-ask.ts";
import {
  sheetHtml,
  sheetModel,
  type SheetInput,
} from "./sheet-bastion-view.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The middle of dnd5e's Bastion tab (docs/PLAN.md 8.9): the root of a
 * small chunk the entry loads on the sheet's first render. The entry
 * reads the documents and hands over the requests (Pay, Maintain), so the
 * chunk reaches no module the GM's chunk also reaches (docs/PLAN.md 13,
 * item 185).
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface SheetBastionDeps {
  readonly localize: Localize;
  /** Opens the Bastion window, on a tab and at a facility if named. */
  readonly openBastion: (
    characterUuid: string,
    tab?: string,
    facilityId?: string,
  ) => unknown;
  /** Pays an open ledger entry through the GM's client, and says so. */
  readonly pay: (character: ActorDocument, entryId: string) => Promise<void>;
  /** Chooses Maintain through the GM's client, and says so. */
  readonly maintain: (character: ActorDocument) => Promise<void>;
  /** Owners may change orders, so Maintain needs no confirmation. */
  readonly changeOrders: () => boolean;
  /** Foundry's yes-or-no dialog. */
  readonly confirm: Confirm;
  readonly onError: (error: unknown) => void;
}

interface SectionLike {
  innerHTML: string;
  addEventListener(
    type: "click",
    fn: (event: { target: unknown }) => void,
  ): void;
  querySelector(selector: string): unknown;
  contains?(node: unknown): boolean;
}

interface ButtonLike {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  disabled?: boolean;
}

interface Usable {
  use?(options: object): Promise<unknown> | undefined;
}

/** dnd5e's own use of the facility, which offers its orders. */
function useFacility(
  character: ActorDocument,
  id: string,
  deps: SheetBastionDeps,
): void {
  const facility = character.items.get(id) as Usable | undefined;
  facility?.use?.({ chooseActivity: true })?.catch(deps.onError);
}

function ask(
  button: ButtonLike,
  asked: Promise<void>,
  deps: SheetBastionDeps,
): void {
  button.disabled = true;
  asked.catch((error: unknown) => {
    button.disabled = false;
    deps.onError(error);
  });
}

const STEP_BUTTONS =
  "[data-ib-open-bastion], [data-ib-open-guide], [data-ib-tile], [data-ib-step-pay], [data-ib-step-maintain], [data-ib-step-answer], [data-ib-step-order]";

/** One click handler for the module's own buttons; dnd5e runs the rest. */
function onClick(
  target: unknown,
  character: ActorDocument,
  deps: SheetBastionDeps,
): void {
  const found = target as { closest?(selector: string): unknown } | null;
  const button = found?.closest?.(STEP_BUTTONS) as ButtonLike | null;
  const data = button?.dataset;
  if (!button || !data) return;
  if (data.ibOpenBastion !== undefined) deps.openBastion(character.uuid);
  else if (data.ibOpenGuide !== undefined)
    deps.openBastion(character.uuid, "guide");
  else if (data.ibTile)
    deps.openBastion(character.uuid, "facilities", data.ibTile);
  else if (data.ibStepAnswer !== undefined)
    deps.openBastion(character.uuid, "overview");
  else if (data.ibStepOrder) useFacility(character, data.ibStepOrder, deps);
  else if (data.ibStepPay)
    ask(button, deps.pay(character, data.ibStepPay), deps);
  else ask(button, maintainAsked(character, deps), deps);
}

/** Maintain, once confirmed when it can't be taken back. */
async function maintainAsked(
  character: ActorDocument,
  deps: SheetBastionDeps,
): Promise<void> {
  const l = (key: string) => deps.localize(key);
  if (await maintainConfirmed(deps.changeOrders(), l, deps.confirm))
    await deps.maintain(character);
}

/** Sections already wired; a redraw only replaces their HTML. */
const wired = new WeakSet<object>();

/** Draws the module's part of the tab into `section`, keeping the focus. */
export function drawSheet(
  section: SectionLike,
  character: ActorDocument,
  input: SheetInput,
  deps: SheetBastionDeps,
): void {
  const html = sheetHtml(sheetModel(input), deps.localize);
  if (html === section.innerHTML) return;
  const focus = focusedKey(section);
  section.innerHTML = html;
  refocus(section, focus);
  if (wired.has(section)) return;
  wired.add(section);
  section.addEventListener("click", (event) => {
    onClick(event.target, character, deps);
  });
}

export const sheetBastion = Object.freeze({ draw: drawSheet });

export type SheetBastionChunk = typeof sheetBastion;
