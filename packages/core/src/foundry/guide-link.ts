import { MODULE_ID } from "../constants.ts";
import { escapeHtml } from "./html.ts";

/**
 * The "?" beside a part of the Bastion window (docs/PLAN.md 8.9): it
 * opens the Guide tab at the section that explains that part, the focus
 * on the section's title.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

/** The guide's sections, in reading order. */
export const GUIDE_SECTIONS = [
  "bastion",
  "facilities",
  "turns",
  "orders",
  "money",
  "storage",
  "people",
  "events",
] as const;

export type GuideSection = (typeof GUIDE_SECTIONS)[number];

const G = `${MODULE_ID}.guide`;

function isGuideSection(value: unknown): value is GuideSection {
  return GUIDE_SECTIONS.some((s) => s === value);
}

/** A small "?" button, named for screen readers by the section it opens. */
export function guideLinkHtml(section: GuideSection, l: Localize): string {
  const label = escapeHtml(
    l(`${G}.help`, { section: l(`${G}.${section}.title`) }),
  );
  return `<button type="button" class="ib-btn ib-help" data-ib-guide-link="${section}" aria-label="${label}" title="${label}">?</button>`;
}

interface LinkLike {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  addEventListener(type: "click", fn: () => void): void;
}

interface HeadingLike {
  focus(): void;
  scrollIntoView?(options: object): void;
}

interface LinkRoot {
  querySelectorAll(selector: string): Iterable<unknown>;
  querySelector(selector: string): unknown;
}

/** Wires the "?" links: each shows the guide, then its section's title. */
export function wireGuideLinks(root: LinkRoot, openGuide: () => void): void {
  for (const link of root.querySelectorAll(
    "[data-ib-guide-link]",
  ) as Iterable<LinkLike>) {
    const section = link.dataset.ibGuideLink;
    if (!isGuideSection(section)) continue;
    link.addEventListener("click", () => {
      openGuide();
      const heading = root.querySelector(
        `[data-ib-guide-sec="${section}"]`,
      ) as HeadingLike | null;
      heading?.scrollIntoView?.({ block: "start" });
      heading?.focus();
    });
  }
}
