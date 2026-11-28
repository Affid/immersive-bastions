/**
 * Keeps the keyboard focus and typed values across a window's redraw. The
 * module's windows replace their HTML when documents change, which would
 * drop the focus on the page and what was typed into a field; the control
 * with the focus, and each field's value, are named before the redraw by
 * the control's id or its `data-ib-*` attributes and put back after. A
 * list keeps its choice only when marked `data-ib-keep` (a choice a button
 * then acts on); a list that acts as soon as it changes starts afresh.
 */

interface Named {
  readonly id?: string;
  readonly attributes?: ArrayLike<{
    readonly name: string;
    readonly value: string;
  }>;
  value?: string;
  focus?(): void;
}

interface Finds {
  querySelector(selector: string): unknown;
}

interface Root extends Finds {
  contains?(node: unknown): boolean;
}

interface Lists {
  querySelectorAll(selector: string): Iterable<unknown>;
}

/** CSS's own escape where there is one; quotes and backslashes otherwise. */
function escaped(value: string): string {
  const css = (globalThis as { CSS?: { escape?(v: string): string } }).CSS;
  return css?.escape
    ? css.escape(value)
    : value.replace(/["\\]/g, (c) => `\\${c}`);
}

/** A selector naming the control by its `data-ib-*` attributes, if it has any. */
function dataKey(control: Named): string | undefined {
  const parts = Array.from(control.attributes ?? [])
    .filter((a) => a.name.startsWith("data-ib-"))
    .map((a) => `[${a.name}="${escaped(a.value)}"]`);
  return parts.length > 0 ? parts.join("") : undefined;
}

/** A selector for the focused control inside `root`, if it can be named. */
export function focusedKey(root: Root): string | undefined {
  const doc = (globalThis as { document?: { activeElement?: Named | null } })
    .document;
  const active = doc?.activeElement;
  if (!active || root.contains?.(active) !== true) return undefined;
  return active.id ? `#${escaped(active.id)}` : dataKey(active);
}

/** The control a selector names; none when it names nothing or fails. */
function find(root: Finds, key: string): Named | null {
  try {
    return root.querySelector(key) as Named | null;
  } catch {
    // A selector that fails names nothing: the redraw goes on.
    return null;
  }
}

/** Focuses again the control named before the redraw; whether it could. */
export function refocus(root: Finds, key: string | undefined): boolean {
  if (!key) return false;
  const control = find(root, key);
  if (!control?.focus) return false;
  control.focus();
  return true;
}

/** What the window's named fields and kept lists hold now, by selector. */
export function typedValues(root: Lists): ReadonlyMap<string, string> {
  const values = new Map<string, string>();
  for (const field of root.querySelectorAll("input, select[data-ib-keep]")) {
    const named = field as Named;
    const key = dataKey(named);
    if (key && typeof named.value === "string") values.set(key, named.value);
  }
  return values;
}

/** Puts back what was typed, into the fields still there. */
export function restoreValues(
  root: Finds,
  values: ReadonlyMap<string, string>,
): void {
  for (const [key, value] of values) {
    const field = find(root, key);
    if (field && field.value !== value) field.value = value;
  }
}
