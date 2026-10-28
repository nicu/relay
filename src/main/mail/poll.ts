// When mail is read (docs/plans/email.md › Sync): at once on start, then
// every 2 minutes while a Relay window has focus and every 5 while none
// has; a window coming to the front reads at once when the last read is
// 2 minutes old. After a failure the next read waits as long as the
// source asks (Google's Retry-After), or a growing pause. No push.

export const POLL_FOCUSED_MS = 2 * 60_000;
export const POLL_BACKGROUND_MS = 5 * 60_000;
/** Pauses after failures in a row, before Google's own wait is known. */
export const RETRY_MS = [30_000, 60_000, 120_000, 300_000];

/** How long until the next read: the focused or background interval. */
export const pollDelay = (focused: boolean) =>
  focused ? POLL_FOCUSED_MS : POLL_BACKGROUND_MS;

export interface PollerDeps {
  /** One read; resolves when done (its failure already reported). */
  run: () => Promise<void>;
  /** Whether a Relay window has focus now. */
  focused: () => boolean;
  now?: () => number;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

export class Poller {
  private timer: unknown = null;
  private running: Promise<void> | null = null;
  private stopped = true;
  private lastRun = 0;
  private failures = 0;
  /** At least this long before the next read (a failure's pause). */
  private holdUntil = 0;
  private now: () => number;
  private setTimer: (run: () => void, ms: number) => unknown;
  private clearTimer: (timer: unknown) => void;

  constructor(private deps: PollerDeps) {
    this.now = deps.now ?? Date.now;
    this.setTimer =
      deps.setTimer ??
      ((run, ms) => {
        const timer = setTimeout(run, ms);
        timer.unref();
        return timer;
      });
    this.clearTimer =
      deps.clearTimer ?? ((timer) => clearTimeout(timer as NodeJS.Timeout));
  }

  /** Reads at once, then on the intervals. */
  start() {
    this.stopped = false;
    this.failures = 0;
    this.holdUntil = 0;
    void this.tick();
  }

  stop() {
    this.stopped = true;
    this.cancel();
  }

  /** Reads now (Check now, wake, back online); a failure's pause is lifted. */
  pollNow(): Promise<void> {
    this.holdUntil = 0;
    return this.tick();
  }

  /** A window came to the front or went: read now if due, else re-time. */
  focusChanged() {
    if (this.stopped || this.running) return;
    this.schedule();
  }

  /** The last read worked: back to the plain intervals. */
  succeeded() {
    this.failures = 0;
    this.holdUntil = 0;
  }

  /** The last read failed: wait `ms` (Google's ask), else a growing pause. */
  failed(ms?: number) {
    const pause = RETRY_MS[Math.min(this.failures, RETRY_MS.length - 1)];
    this.failures++;
    this.holdUntil = this.now() + Math.max(ms ?? 0, pause);
  }

  /** Milliseconds until the next read as things stand. */
  nextIn(): number {
    const due = this.lastRun + pollDelay(this.deps.focused());
    return Math.max(0, Math.max(due, this.holdUntil) - this.now());
  }

  private cancel() {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
  }

  private schedule() {
    this.cancel();
    if (this.stopped) return;
    const wait = this.nextIn();
    this.timer = this.setTimer(() => {
      this.timer = null;
      void this.tick();
    }, wait);
  }

  private tick(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    // One read at a time: asked during one, it's the one that answers.
    if (this.running) return this.running;
    this.cancel();
    this.lastRun = this.now();
    this.running = this.deps.run().finally(() => {
      this.running = null;
      this.schedule();
    });
    return this.running;
  }
}
