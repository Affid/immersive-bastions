/**
 * Keeps the keyboard focus across a window's redraw. The module's windows
 * replace their HTML when documents change, which would drop the focus
 * on the page; the control that had it is named before the redraw and
 * focused again after, by its id or its `data-ib-*` attributes.
 */

interface Named {
  readonly id?: string;
  readonly attributes?: ArrayLike<{
    readonly name: string;
    readonly value: string;
  }>;
  focus?(): void;
}

interface Root {
  contains?(node: unknown): boolean;
  querySelector(selector: string): unknown;
}

const quoted = (value: string): string =>
  `"${value.replace(/["\\]/g, (c) => `\\${c}`)}"`;

/** A selector for the focused control inside `root`, if it can be named. */
export function focusedKey(root: Root): string | undefined {
  const doc = (globalThis as { document?: { activeElement?: Named | null } })
    .document;
  const active = doc?.activeElement;
  if (!active || root.contains?.(active) !== true) return undefined;
  if (active.id) return `#${active.id}`;
  const parts = Array.from(active.attributes ?? [])
    .filter((a) => a.name.startsWith("data-ib-"))
    .map((a) => `[${a.name}=${quoted(a.value)}]`);
  return parts.length > 0 ? parts.join("") : undefined;
}

/** Focuses again the control named before the redraw. */
export function refocus(root: Root, key: string | undefined): void {
  if (!key) return;
  (root.querySelector(key) as Named | null)?.focus?.();
}
