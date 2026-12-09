import { MODULE_ID } from "../constants.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { refusalText } from "./gm-refusal.ts";
import type { GmAnswer } from "./gm-request.ts";
import { askCancel, type DialogWait } from "./order-cancel-ask.ts";
import { ORDER_CHANGE_ACTION } from "./order-change-wiring.ts";
import { orderLines } from "./order-open.ts";
import type { FoundryPort } from "./port.ts";
import type { Redraws } from "./turn-panel.ts";
import type { ActorDocument } from "./types.ts";
import { goldText } from "./html.ts";

/**
 * Cancel order, Change order and Give orders instead
 * (docs/PLAN-PLAY-FIXES.md 6), from the Bastion window and the Turn
 * Console: each a request to the active GM's client, which checks the
 * caller and the order again.
 */
export interface OrderUiDeps {
  readonly port: FoundryPort;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly isGM: () => boolean;
  readonly onError: (error: unknown) => void;
}

interface Usable {
  use?(options: object): Promise<unknown> | undefined;
}

const T = `${MODULE_ID}.orderChange`;

/** Tells how a cancel went; true when it went through. */
export function tellCancelled(
  answer: GmAnswer,
  room: string,
  port: Pick<FoundryPort, "localize" | "notify">,
): boolean {
  if (!answer.ok) {
    port.notify("warn", refusalText(answer.code, port, room));
    return false;
  }
  const gold = (answer.value as { gold?: unknown } | undefined)?.gold;
  const done = port.localize(`${T}.done`, { room });
  const back =
    typeof gold === "number" && gold > 0
      ? ` ${port.localize(`${T}.doneGold`, { gold: goldText(gold) })}`
      : "";
  port.notify("info", `${done}${back}`);
  return true;
}

/** Cancel once asked; Change then opens dnd5e's order choice. */
export async function cancelOrderAsked(
  character: ActorDocument,
  facilityId: string,
  change: boolean,
  deps: OrderUiDeps,
  wait?: DialogWait,
): Promise<boolean> {
  const bastion = findBastionActor(character, deps.port);
  const line = orderLines(character, bastion, deps.port).find(
    (o) => o.facilityId === facilityId,
  );
  if (!line) return false;
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(key, data);
  const question = { line, isGM: deps.isGM(), owner: character.name };
  // No dialog given: Foundry's own (askCancel's default).
  const answer = await askCancel(question, l, wait);
  if (!answer) return false;
  const result = await deps.askGm(ORDER_CHANGE_ACTION, {
    characterUuid: character.uuid,
    how: "cancel",
    facilityId,
    ...(answer.refund === null ? {} : { refund: answer.refund }),
  });
  if (!tellCancelled(result, line.room, deps.port)) return false;
  if (change)
    await (character.items.get(facilityId) as Usable | undefined)?.use?.({
      chooseActivity: true,
    });
  return true;
}

/** "Give orders instead": an open Maintain taken back. */
export async function takeBackMaintain(
  character: ActorDocument,
  deps: Pick<OrderUiDeps, "askGm" | "port">,
): Promise<void> {
  const answer = await deps.askGm(ORDER_CHANGE_ACTION, {
    characterUuid: character.uuid,
    how: "back",
  });
  if (!answer.ok) {
    deps.port.notify("warn", refusalText(answer.code, deps.port));
    return;
  }
  const back = answer.value === "taken-back";
  const key = `${MODULE_ID}.turns.maintain.${back ? "taken-back" : "locked"}`;
  deps.port.notify(back ? "info" : "warn", deps.port.localize(key));
}

interface ButtonLike {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  disabled: boolean;
}

/** Cancel and Change on the Facilities cards and in the next steps. */
export function wireOrderButtons(
  panel: Pick<Element, "addEventListener">,
  app: Redraws,
  character: ActorDocument,
  deps: OrderUiDeps,
): void {
  panel.addEventListener("click", (event) => {
    const target = event.target as { closest?(s: string): unknown } | null;
    const button = target?.closest?.(
      "[data-ib-order-cancel], [data-ib-order-change]",
    ) as ButtonLike | null | undefined;
    const change = button?.dataset.ibOrderChange;
    const id = change ?? button?.dataset.ibOrderCancel;
    if (!button || id === undefined) return;
    button.disabled = true;
    cancelOrderAsked(character, id, change !== undefined, deps)
      .then(() => app.render())
      .catch((error: unknown) => {
        button.disabled = false;
        deps.onError(error);
      });
  });
}
