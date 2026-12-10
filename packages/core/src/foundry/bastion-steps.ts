import { MODULE_ID } from "../constants.ts";
import type { BastionSummary } from "../domain/next-steps.ts";
import { tellOutcome } from "./chat.ts";
import { SETTLE_ACTION } from "./gm-settle.ts";
import { guideLinkHtml } from "./guide-link.ts";
import { escapeHtml } from "./html.ts";
import { stepButtonHtml, stepText } from "./next-steps-view.ts";
import type { TurnDeps } from "./turn-engine.ts";
import { maintainAsked, type Redraws } from "./turn-panel.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Next steps at the top of the Bastion window's Overview
 * (docs/PLAN.md 8.9), each with its button, then the facilities at
 * work and when they finish.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.steps`;

/**
 * The steps; `orderButtons` gives a working facility's Cancel and Change
 * while its order is open (docs/PLAN-PLAY-FIXES.md 6), else nothing.
 */
export function stepsHtml(
  summary: BastionSummary,
  l: Localize,
  orderButtons: (facilityId: string, name: string) => string = () => "",
): string {
  const steps = summary.steps.map(
    (step) =>
      `<li><span class="ib-grow">${escapeHtml(stepText(step, l))}</span>${stepButtonHtml(step, l)}</li>`,
  );
  const working = summary.facilities
    .filter((f) => f.status === "working")
    .map((f) => {
      const text = l(`${T}.working`, {
        facility: f.name,
        order: l(`DND5E.FACILITY.Orders.${f.order}.inf`),
        days: String(f.daysLeft),
      });
      const chip = `<span class="ib-chip">${escapeHtml(l(`${T}.nothing`))}</span>`;
      return `<li><span class="ib-grow">${escapeHtml(text)}</span>${orderButtons(f.id, f.name) || chip}</li>`;
    });
  return `<section class="ib-card"><h3 class="ib-card-title">${escapeHtml(l(`${T}.title`))} ${guideLinkHtml("bastion", l)}</h3><ul class="ib-next">${[...steps, ...working].join("")}</ul></section>`;
}

interface ButtonLike {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  disabled?: boolean;
}

type StepDeps = Pick<TurnDeps, "port" | "askGm" | "onError" | "settings">;

async function pay(
  character: ActorDocument,
  entryId: string,
  deps: StepDeps,
): Promise<void> {
  const answer = await deps.askGm(SETTLE_ACTION, {
    characterUuid: character.uuid,
    entryId,
    how: "pay",
  });
  tellOutcome(answer, `${MODULE_ID}.cards.outcome`, deps.port);
}

function asked(
  button: ButtonLike,
  request: Promise<void>,
  app: Redraws,
  deps: StepDeps,
): void {
  button.disabled = true;
  request
    .then(() => app.render())
    .catch((error: unknown) => {
      button.disabled = false;
      deps.onError(error);
    });
}

const BUTTONS =
  "[data-ib-step-pay], [data-ib-step-maintain], [data-ib-step-answer], [data-ib-step-order]";

/** Wires the steps' buttons: requests, dnd5e's order use, the events. */
export function wireSteps(
  panel: Element,
  app: Redraws,
  character: ActorDocument,
  deps: StepDeps,
): void {
  panel.addEventListener("click", (event) => {
    const target = event.target as { closest?(s: string): unknown } | null;
    const button = target?.closest?.(BUTTONS) as ButtonLike | null;
    const data = button?.dataset;
    if (!button || !data) return;
    if (data.ibStepPay)
      asked(button, pay(character, data.ibStepPay, deps), app, deps);
    else if (data.ibStepMaintain !== undefined)
      asked(button, maintainAsked(character, deps), app, deps);
    else if (data.ibStepOrder) {
      const facility = character.items.get(data.ibStepOrder) as
        { use?(o: object): Promise<unknown> | undefined } | undefined;
      facility?.use?.({ chooseActivity: true })?.catch(deps.onError);
    } else
      (
        panel.querySelector("[data-ib-choices]") as {
          scrollIntoView?(): void;
        } | null
      )?.scrollIntoView?.();
  });
}
