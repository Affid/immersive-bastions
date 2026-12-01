import { MODULE_ID } from "../constants.ts";
import type { BastionWindowBase, TabPart } from "./bastion-window.ts";
import { GUIDE_SECTIONS, type GuideSection } from "./guide-link.ts";
import { escapeHtml } from "./html.ts";

/**
 * The Bastion window's Guide tab (docs/PLAN-UX.md 3.3): bastions in short
 * sections, in the module's own words (no DMG text), each ending with
 * what the module does for you. The "?" links open it at a section.
 */

type Localize = (key: string) => string;

const G = `${MODULE_ID}.guide`;

/** dnd5e's orders, each explained in a line under "Orders". */
const ORDERS = [
  "craft",
  "harvest",
  "trade",
  "recruit",
  "research",
  "empower",
  "enlarge",
  "build",
] as const;

const text = (l: Localize, key: string): string => escapeHtml(l(key));

function ordersList(l: Localize): string {
  const items = ORDERS.map(
    (o) => `<li>${text(l, `${G}.orderLines.${o}`)}</li>`,
  );
  return `<ul class="ib-list">${items.join("")}</ul>`;
}

function sectionHtml(section: GuideSection, l: Localize): string {
  return [
    `<section class="ib-card">`,
    `<h3 class="ib-card-title" tabindex="-1" data-ib-guide-sec="${section}">${text(l, `${G}.${section}.title`)}</h3>`,
    `<p>${text(l, `${G}.${section}.body`)}</p>`,
    section === "orders" ? ordersList(l) : "",
    `<p><strong>${text(l, `${G}.inModule`)}</strong> ${text(l, `${G}.${section}.module`)}</p>`,
    `</section>`,
  ].join("");
}

export function guideHtml(l: Localize): string {
  return [
    `<p class="ib-muted">${text(l, `${G}.intro`)}</p>`,
    ...GUIDE_SECTIONS.map((s) => sectionHtml(s, l)),
  ].join("");
}

export const guidePart: TabPart<BastionWindowBase> = {
  tab: "guide",
  html: (_character, _deps, l) => guideHtml(l),
  // The guide has nothing to wire: the window wires the "?" links.
  wire: () => undefined,
};
