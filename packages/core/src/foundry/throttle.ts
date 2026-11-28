/** Open windows redraw at most once a second. */
export const REFRESH_MS = 1000;

/**
 * Calls `fn` at once, then at most once every `ms` milliseconds: calls
 * made while waiting are folded into one at the end of the wait.
 */
export function throttle(fn: () => void, ms: number): () => void {
  let last = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = (): void => {
    timer = undefined;
    last = Date.now();
    fn();
  };
  return () => {
    if (timer !== undefined) return;
    // Capped: a clock set back mustn't hold calls for hours.
    const wait = Math.min(ms, last + ms - Date.now());
    if (wait <= 0) run();
    else timer = setTimeout(run, wait);
  };
}
