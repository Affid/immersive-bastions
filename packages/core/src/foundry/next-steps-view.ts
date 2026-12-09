import { MODULE_ID } from "../constants.ts";
import type { NextStep } from "../domain/next-steps.ts";
import { escapeHtml, goldText } from "./html.ts";

/**
 * Next steps in words, each with its button (docs/PLAN.md 8.9), for
 * the sheet's Bastion tab and the Bastion window's Overview. The buttons
 * carry `data-ib-step-*` attributes; whoever draws them wires them.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.steps`;

const orderName = (order: string, l: Localize): string =>
  order ? l(`DND5E.FACILITY.Orders.${order}.inf`) : "";

export function stepText(step: NextStep, l: Localize): string {
  switch (step.kind) {
    case "pay":
    case "locked":
      return l(`${T}.${step.kind}`, {
        facility: step.name,
        order: orderName(step.order, l),
        gold: goldText(step.gp),
      });
    case "held":
    case "idle":
      return l(`${T}.${step.kind}`, { facility: step.name });
    case "answer":
      return l(`${T}.answer`, { count: String(step.count) });
    case "absent":
      return l(`${T}.absent.${step.reason}`);
    default:
      return l(`${T}.${step.kind}`);
  }
}

/** The step's button, or nothing when there is nothing to do. */
export function stepButtonHtml(
  step: NextStep,
  l: Localize,
  primary = true,
): string {
  const button = (attr: string, text: string, label?: string): string => {
    const aria = label ? ` aria-label="${escapeHtml(label)}"` : "";
    const cls = primary ? "ib-btn ib-primary" : "ib-btn";
    return `<button type="button" class="${cls}" ${attr}${aria}>${escapeHtml(text)}</button>`;
  };
  switch (step.kind) {
    case "pay":
    case "locked": {
      const gold = goldText(step.gp);
      return button(
        `data-ib-step-pay="${escapeHtml(step.entryId)}"`,
        l(`${T}.buttons.pay`, { gold }),
        l(`${T}.payFor`, { gold, facility: step.name }),
      );
    }
    case "idle":
      return button(
        `data-ib-step-order="${escapeHtml(step.facilityId)}"`,
        l(`${T}.buttons.order`),
        l(`${T}.orderIn`, { facility: step.name }),
      );
    case "choose":
      return button("data-ib-step-maintain", l(`${T}.buttons.maintain`));
    case "answer":
      return button("data-ib-step-answer", l(`${T}.buttons.answer`));
    default:
      return "";
  }
}
