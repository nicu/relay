// Long work on main's thread, in slices: after each few milliseconds the
// event loop gets a turn (`setImmediate`), so windows' input, IPC and
// Jira's answers aren't held up while a big read is shaped (Triage's
// suggestions for hundreds of issues). docs/data-layer.md › Load log.

/** How long one slice may hold main's thread before it lets others run. */
export const SLICE_MS = 8;

const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve));

/**
 * Runs `step` on each item in order, giving the event loop a turn whenever
 * a slice has run for `SLICE_MS`. The same as a loop, only never one long
 * block.
 */
export async function eachInSlices<T>(
  items: readonly T[],
  step: (item: T, index: number) => void,
  { sliceMs = SLICE_MS, now = () => performance.now() } = {},
): Promise<void> {
  let started = now();
  for (let index = 0; index < items.length; index++) {
    step(items[index], index);
    if (now() - started >= sliceMs && index < items.length - 1) {
      await nextTurn();
      started = now();
    }
  }
}
