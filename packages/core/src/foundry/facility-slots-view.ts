import { MODULE_ID } from "../constants.ts";
import type { FacilityKind, Slots } from "../domain/next-steps.ts";
import { guideLinkHtml } from "./guide-link.ts";
import { escapeHtml } from "./html.ts";

/**
 * The slot line on top of the Bastion window's Facilities tab
 * (docs/PLAN.md 8.9): how many facilities of each kind are chosen of
 * those dnd5e allows, and for whoever manages the bastion, buttons that
 * run dnd5e's own picker: a special facility for a free slot, a basic
 * one for a free slot or to build.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.bastion.rooms`;

function countHtml(kind: FacilityKind, slots: Slots, l: Localize): string {
  const text = l(`${T}.slots.${kind}`, {
    value: String(slots.value),
    max: String(slots.max),
  });
  const free =
    slots.free > 0
      ? ` <span class="ib-muted">${escapeHtml(l(`${T}.slots.free`, { count: String(slots.free) }))}</span>`
      : "";
  return `<span><strong>${escapeHtml(text)}</strong>${free}</span>`;
}

function button(kind: FacilityKind, text: string, primary: boolean): string {
  const cls = primary ? "ib-btn ib-primary" : "ib-btn";
  return `<button type="button" class="${cls}" data-ib-room-choose="${kind}">${escapeHtml(text)}</button>`;
}

function buttonsHtml(
  slots: Readonly<Record<FacilityKind, Slots>>,
  l: Localize,
): string {
  const { basic, special } = slots;
  const buttons = [
    ...(special.free > 0
      ? [button("special", l(`${T}.chooseSpecial`), true)]
      : []),
    ...(basic.max > 0
      ? [
          basic.free > 0
            ? button("basic", l(`${T}.chooseBasic`), special.free === 0)
            : button("basic", l(`${T}.buildBasic`), false),
        ]
      : []),
  ];
  return buttons.length > 0
    ? `<span class="ib-row ib-end">${buttons.join("")}</span>`
    : "";
}

/** The bar, with `extra` (the GM's drawing line) on a line of its own. */
export function slotsLineHtml(
  slots: Readonly<Record<FacilityKind, Slots>>,
  canManage: boolean,
  l: Localize,
  extra = "",
): string {
  const counts =
    countHtml("special", slots.special, l) + countHtml("basic", slots.basic, l);
  const buttons = canManage ? buttonsHtml(slots, l) : "";
  return `<div class="ib-slotbar ib-row"><span class="ib-row">${counts}${guideLinkHtml("facilities", l)}</span>${buttons}${extra}</div>`;
}
