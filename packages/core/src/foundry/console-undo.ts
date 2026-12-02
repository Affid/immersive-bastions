import { MODULE_ID } from "../constants.ts";
import { undoLabel, type UndoView } from "./console-undo-view.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { FoundryPort } from "./port.ts";
import type { RevertUi } from "./turn-undo-wiring.ts";

/**
 * The Turn Console's undo (docs/PLAN-REVERT.md 3.8), in the console's
 * chunk: what the preview shows, its ticks, Cancel and Undo, one request
 * per ticked character to the active GM's client.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface UndoDeps {
  readonly revert?: RevertUi;
  readonly port: FoundryPort;
  /** Tells a refusal in the GM's words. */
  readonly tell?: (answer: GmAnswer) => void;
  readonly onError: (error: unknown) => void;
}

/** The toolbar button and the card, as the window shows them. */
export interface UndoPart {
  readonly available: boolean;
  readonly open: boolean;
  readonly view?: UndoView;
}

interface UndoElement {
  addEventListener(event: string, fn: () => void): void;
  readonly dataset: Readonly<Record<string, string | undefined>>;
  checked?: boolean;
  disabled?: boolean;
  textContent?: string | null;
}

export interface UndoRoot {
  querySelector(selector: string): UndoElement | null;
  querySelectorAll(selector: string): Iterable<UndoElement>;
}

export interface UndoUi {
  readonly toggle: () => void;
  readonly close: () => void;
  readonly tick: (uuid: string, on: boolean) => void;
}

const T = `${MODULE_ID}.console.undo`;

/** What the toolbar and the card show now. */
export async function undoPart(
  deps: UndoDeps,
  open: boolean,
  unticked: ReadonlySet<string>,
): Promise<UndoPart | undefined> {
  const { revert } = deps;
  if (!revert) return undefined;
  try {
    const available = await revert.available();
    if (!open) return { available, open };
    return {
      available,
      open,
      view: { previews: await revert.preview(), unticked },
    };
  } catch (error: unknown) {
    deps.onError(error);
    return undefined;
  }
}

interface Ticked {
  readonly uuid: string;
  readonly turn: number;
  readonly name: string;
}

/** One request each, in turn; then one notice for those undone. */
export async function runUndo(
  items: readonly Ticked[],
  deps: UndoDeps,
  l: Localize,
): Promise<void> {
  const { revert } = deps;
  if (!revert) return;
  let undone = 0;
  for (const item of items) {
    const answer = await revert.undo(item.uuid, item.turn);
    const result = answer.ok
      ? (answer.value as { result?: unknown } | null)?.result
      : undefined;
    if (result === "reverted") undone += 1;
    else if (answer.ok)
      deps.port.notify("warn", l(`${T}.changed`, { name: item.name }));
    else deps.tell?.(answer);
  }
  if (undone > 0)
    deps.port.notify("info", l(`${T}.done`, { count: String(undone) }));
}

function tickedIn(root: UndoRoot): Ticked[] {
  return [...root.querySelectorAll("[data-ib-undo-tick]")].flatMap((box) => {
    const {
      ibUndoTick: uuid,
      ibUndoTurn: turn,
      ibUndoName: name,
    } = box.dataset;
    return box.checked && !box.disabled && uuid && turn
      ? [{ uuid, turn: Number(turn), name: name ?? "" }]
      : [];
  });
}

/** The toolbar's button and the card's ticks, Cancel and Undo. */
export function wireUndo(
  root: UndoRoot,
  deps: UndoDeps,
  ui: UndoUi,
  l: Localize,
): void {
  root
    .querySelector("[data-ib-console='undo']")
    ?.addEventListener("click", ui.toggle);
  root
    .querySelector("[data-ib-undo='cancel']")
    ?.addEventListener("click", ui.close);
  const go = root.querySelector("[data-ib-undo='go']");
  const label = root.querySelector("[data-ib-undo-label]");
  for (const box of root.querySelectorAll("[data-ib-undo-tick]"))
    box.addEventListener("change", () => {
      ui.tick(box.dataset.ibUndoTick ?? "", box.checked === true);
      const count = tickedIn(root).length;
      if (go) go.disabled = count === 0;
      if (label) label.textContent = undoLabel(count, l);
    });
  go?.addEventListener("click", () => {
    const items = tickedIn(root);
    if (go.disabled || items.length === 0) return;
    go.disabled = true;
    runUndo(items, deps, l).catch(deps.onError).finally(ui.close);
  });
}
