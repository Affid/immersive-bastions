/** An element the focus can go back to. */
export interface Focusable {
  focus?(): void;
}

/** What has the focus now, to give it back when a window closes. */
export function focused(): Focusable | null {
  const doc = (globalThis as { document?: { activeElement?: Focusable } })
    .document;
  return doc?.activeElement ?? null;
}
