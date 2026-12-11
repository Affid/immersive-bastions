/**
 * Keeps the keyboard focus, typed values and the scroll across a window's
 * redraw. The module's windows replace their HTML when documents change,
 * which would drop the focus on the page and what was typed into a field;
 * the control with the focus, and each field's value, are named before the
 * redraw by the control's id or its `data-ib-*` attributes and put back
 * after. A list keeps its choice only when marked `data-ib-keep` (a choice
 * a button then acts on); a list that acts as soon as it changes starts
 * afresh. Every window fills its content through `fill`, and skips a
 * redraw that draws the same through `createFiller` (docs/PLAN.md 13,
 * item 354). A button whose work still runs is drawn off (`createPressKeeper`).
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

/** A window's content, as a redraw fills it. */
export interface Fillable extends Root, Lists {
  innerHTML: string;
  scrollTop?: number;
}

/** Where the focus goes after a redraw, if not back to its control. */
export interface FocusRule {
  /** The control to focus in place of the one that had the focus. */
  readonly instead?: (key: string) => string | undefined;
  /** Where the focus goes when its control is gone. */
  readonly fallback?: string;
}

/**
 * Puts new HTML in a window's content, keeping the scroll, what was typed
 * and the focus. What was typed goes back before `wire`, so the wiring
 * sees what was picked.
 */
export function fill(
  content: Fillable,
  html: string,
  wire: () => void,
  rule: FocusRule = {},
): void {
  const scroll = content.scrollTop ?? 0;
  const focus = focusedKey(content);
  const values = typedValues(content);
  content.innerHTML = html;
  restoreValues(content, values);
  wire();
  content.scrollTop = scroll;
  if (!focus) return;
  if (!refocus(content, rule.instead?.(focus) ?? focus))
    refocus(content, rule.fallback);
}

/** Fills a window's content only when what it draws has changed. */
export interface Filler {
  /** Fills, unless this content shows this HTML already; whether it did. */
  fill(
    content: Fillable,
    html: string,
    wire: () => void,
    rule?: FocusRule,
  ): boolean;
  /** The next fill fills whatever it draws: after the window's own action. */
  forget(): void;
}

/**
 * A redraw that draws the same changes nothing: the focus, a pressed
 * button and a half-typed value stay as they are. New content, as after
 * the window was closed and opened again, is always filled.
 */
export function createFiller(): Filler {
  let drawn: { readonly content: Fillable; readonly html: string } | undefined;
  return {
    fill: (content, html, wire, rule) => {
      if (drawn?.content === content && drawn.html === html) return false;
      drawn = { content, html };
      fill(content, html, wire, rule);
      return true;
    },
    forget: () => {
      drawn = undefined;
    },
  };
}

/** A button a press switches off while its work runs. */
export interface KeptButton {
  disabled: boolean;
  readonly dataset: Readonly<Record<string, string | undefined>>;
}

/** A button's `data-ib-*` values as one key; none when it has none. */
function pressKey(button: KeptButton): string | undefined {
  const parts = Object.entries(button.dataset)
    .filter(([name]) => name.startsWith("ib"))
    .map(([name, value]) => `${name}=${value ?? ""}`);
  return parts.length > 0 ? parts.join(";") : undefined;
}

/**
 * Work a window's buttons started, by the buttons' `data-ib-*` values, so
 * a redraw that draws new HTML draws the button of work still running
 * off until the work ends, as Advance is (docs/PLAN.md 13, item 354).
 */
export interface PressKeeper {
  /** Runs the work, unless this button's work runs already. */
  press(button: KeptButton, work: () => Promise<unknown>): Promise<void>;
  /** Switches off the freshly drawn buttons whose work still runs. */
  keep(buttons: Iterable<KeptButton>): void;
}

export function createPressKeeper(): PressKeeper {
  const running = new Map<unknown, readonly KeptButton[]>();
  return {
    press: async (button, work) => {
      const key = pressKey(button) ?? button;
      if (button.disabled || running.has(key)) return;
      running.set(key, [button]);
      button.disabled = true;
      try {
        await work();
      } finally {
        for (const drawn of running.get(key) ?? []) drawn.disabled = false;
        running.delete(key);
      }
    },
    keep: (buttons) => {
      if (running.size === 0) return;
      for (const button of buttons) {
        const key = pressKey(button);
        const drawn = key === undefined ? undefined : running.get(key);
        if (!drawn) continue;
        button.disabled = true;
        running.set(key, [...drawn, button]);
      }
    },
  };
}
