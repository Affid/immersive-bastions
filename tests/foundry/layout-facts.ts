// The facts the layout spec judges (layout-rules.ts), read in the page.
// Playwright sends each function's source to the browser, so none uses
// anything from outside its body: the shared helpers are put on the
// page first, as `globalThis.ibLayout`.
import type {
  ButtonFact,
  GroupFact,
  HelpFact,
  SpillFact,
} from "./layout-rules.ts";

export interface LayoutHelpers {
  readonly visible: (el: Element) => boolean;
  readonly isButton: (el: Element) => boolean;
  readonly ownText: (el: Element) => boolean;
  /** The element's children that are drawn. */
  readonly shown: (el: Element) => readonly Element[];
  /** A span or div of buttons and nothing else. */
  readonly isWrapper: (el: Element) => boolean;
  /** The element and its parent, by tag, classes and `data-ib` names. */
  readonly where: (el: Element, root: Element) => string;
  readonly labelOf: (el: Element) => string;
}

/** Puts the helpers on the page, once per page. */
export function installLayoutHelpers(): void {
  const visible = (el: Element): boolean =>
    el.getClientRects().length > 0 &&
    getComputedStyle(el).visibility !== "hidden";
  const isButton = (el: Element): boolean =>
    el.matches("button, [role='button']");
  const ownText = (el: Element): boolean =>
    [...el.childNodes].some(
      (n) => n.nodeType === Node.TEXT_NODE && !!n.textContent?.trim(),
    );
  const shown = (el: Element): readonly Element[] =>
    [...el.children].filter(visible);
  const name = (e: Element): string =>
    e.tagName.toLowerCase() +
    [...e.classList].map((c) => `.${c}`).join("") +
    [...e.attributes]
      .filter((a) => a.name.startsWith("data-ib"))
      .map((a) => `[${a.name}${a.value ? `="${a.value}"` : ""}]`)
      .join("");
  const helpers: LayoutHelpers = {
    visible,
    isButton,
    ownText,
    shown,
    isWrapper: (el) =>
      el.matches("span, div") &&
      !ownText(el) &&
      shown(el).length > 0 &&
      shown(el).every(isButton),
    where: (el, root) => {
      const parent = el.parentElement;
      return parent && parent !== root
        ? `${name(parent)} > ${name(el)}`
        : name(el);
    },
    labelOf: (el) =>
      el.textContent.trim().replace(/\s+/g, " ").slice(0, 40) ||
      (el.getAttribute("aria-label") ?? ""),
  };
  (globalThis as unknown as { ibLayout: LayoutHelpers }).ibLayout = helpers;
}

export interface EdgeHelpers {
  /** The right edge inside the element's border. */
  readonly edge: (el: Element) => number;
  /** Inside a box, below `root`, that scrolls sideways. */
  readonly scrolls: (el: Element, root: Element) => boolean;
  /** The right end of the element's own text, or -Infinity. */
  readonly textRight: (el: Element) => number;
}

/** Puts the helpers that measure edges on the page, once per page. */
export function installEdgeHelpers(): void {
  const helpers: EdgeHelpers = {
    edge: (el) =>
      el.getBoundingClientRect().right -
      parseFloat(getComputedStyle(el).borderRightWidth),
    scrolls: (el, root) => {
      for (let a = el.parentElement; a && a !== root; a = a.parentElement)
        if (["auto", "scroll"].includes(getComputedStyle(a).overflowX))
          return true;
      return false;
    },
    textRight: (el) => {
      const range = document.createRange();
      const texts = [...el.childNodes].filter(
        (n) => n.nodeType === Node.TEXT_NODE,
      );
      return Math.max(
        -Infinity,
        ...texts.flatMap((t) => {
          range.selectNodeContents(t);
          return [...range.getClientRects()].map((r) => r.right);
        }),
      );
    },
  };
  (globalThis as unknown as { ibEdges: EdgeHelpers }).ibEdges = helpers;
}

/** Every container whose items wrap and that holds two buttons or more. */
export function collectGroups(selector: string): readonly GroupFact[] {
  const h = (globalThis as unknown as { ibLayout: LayoutHelpers }).ibLayout;
  const root = document.querySelector(selector);
  if (!root) throw new Error(`Nothing matches ${selector}`);
  return [...root.querySelectorAll("*")].flatMap((g) => {
    const s = getComputedStyle(g);
    if (!h.visible(g) || !s.display.includes("flex") || s.flexWrap !== "wrap")
      return [];
    const buttons: readonly ButtonFact[] = h.shown(g).flatMap((item) => {
      const members = h.isButton(item)
        ? [item]
        : h.isWrapper(item)
          ? h.shown(item)
          : [];
      return members.map((b) => {
        const r = b.getBoundingClientRect();
        const end = b.matches(".ib-end") || item.matches(".ib-end");
        return { label: h.labelOf(b), top: r.top, bottom: r.bottom, end };
      });
    });
    return buttons.length >= 2 ? [{ where: h.where(g, root), buttons }] : [];
  });
}

/** Each "?" guide link, and whether it shares a line with its text. */
export function collectHelps(selector: string): readonly HelpFact[] {
  const h = (globalThis as unknown as { ibLayout: LayoutHelpers }).ibLayout;
  const root = document.querySelector(selector);
  if (!root) throw new Error(`Nothing matches ${selector}`);
  const links = [...root.querySelectorAll("[data-ib-guide-link]")];
  return links.filter(h.visible).flatMap((link) => {
    // Up through wrappers that hold the link alone.
    let node: Element = link;
    while (
      node.parentElement &&
      node.parentElement !== root &&
      node.parentElement.children.length === 1 &&
      !h.ownText(node.parentElement)
    )
      node = node.parentElement;
    const parent = node.parentElement;
    if (!parent) return [];
    const others = [...parent.childNodes].flatMap((c): DOMRect[] => {
      if (c === node) return [];
      if (c.nodeType === Node.TEXT_NODE && c.textContent?.trim()) {
        const range = document.createRange();
        range.selectNodeContents(c);
        return [...range.getClientRects()];
      }
      return c instanceof Element && h.visible(c)
        ? [c.getBoundingClientRect()]
        : [];
    });
    if (others.length === 0) return [];
    const r = node.getBoundingClientRect();
    const sharesLine = others.some(
      (o) => o.bottom > r.top + 2 && o.top < r.bottom - 2,
    );
    return [{ where: h.where(parent, root), sharesLine }];
  });
}

/**
 * Boxes and text past the right edge of their parent, outermost only,
 * and the content's width; inside a box that scrolls sideways, overflow
 * is by design.
 */
export function collectSpills(selector: string): {
  readonly spills: readonly SpillFact[];
  readonly scrollWidth: number;
  readonly clientWidth: number;
} {
  const h = (globalThis as unknown as { ibLayout: LayoutHelpers }).ibLayout;
  const { edge, scrolls, textRight } = (
    globalThis as unknown as { ibEdges: EdgeHelpers }
  ).ibEdges;
  const root = document.querySelector(selector);
  if (!root) throw new Error(`Nothing matches ${selector}`);
  const past = (el: Element): number => {
    const parent = el.parentElement;
    if (
      !parent ||
      ["absolute", "fixed"].includes(getComputedStyle(el).position)
    )
      return Math.max(0, textRight(el) - edge(el));
    return Math.max(
      el.getBoundingClientRect().right - edge(parent),
      textRight(el) - edge(el),
    );
  };
  const inside = [...root.querySelectorAll("*")].filter(
    (el) => h.visible(el) && !scrolls(el, root),
  );
  const spills = inside.flatMap((el) => {
    const by = past(el);
    const parent = el.parentElement;
    const outer = !parent || parent === root || past(parent) <= 1.5;
    return by > 1.5 && outer
      ? [{ where: h.where(el, root), by: Math.round(by) }]
      : [];
  });
  return {
    spills,
    scrollWidth: root.scrollWidth,
    clientWidth: root.clientWidth,
  };
}
