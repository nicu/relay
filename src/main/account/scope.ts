// What an open account started, so closing it stops all of it
// (docs/plans/multi-account.md › Switching in place): listeners on the app
// and the system, timers, IPC handlers, protocol handlers, processes.

/** Anything with `on` and `removeListener`: `app`, `powerMonitor`, a webContents. */
interface Emitter {
  on(event: string, listener: (...args: never[]) => void): unknown;
  removeListener(event: string, listener: (...args: never[]) => void): unknown;
}

export interface Scope {
  /** Runs `dispose` when the scope closes (the last added runs first). */
  add(dispose: () => void): void;
  /** `emitter.on(event, listener)` until the scope closes. */
  on<A extends unknown[]>(
    emitter: Emitter,
    event: string,
    listener: (...args: A) => void,
  ): void;
  /** `setInterval` until the scope closes. */
  interval(run: () => void, ms: number): ReturnType<typeof setInterval>;
  /** `setTimeout`, cleared if the scope closes first. */
  timeout(run: () => void, ms: number): ReturnType<typeof setTimeout>;
  /** Whether `close` has run: work that finishes late checks it. */
  readonly closed: boolean;
  /** Stops everything added, last first; a failing one doesn't stop the rest. */
  close(): void;
}

export function createScope(): Scope {
  const disposers: (() => void)[] = [];
  let closed = false;
  const scope: Scope = {
    add(dispose) {
      if (closed) {
        dispose();
        return;
      }
      disposers.push(dispose);
    },
    on(emitter, event, listener) {
      const bound = listener as unknown as (...args: never[]) => void;
      emitter.on(event, bound);
      scope.add(() => void emitter.removeListener(event, bound));
    },
    interval(run, ms) {
      const timer = setInterval(run, ms);
      scope.add(() => clearInterval(timer));
      return timer;
    },
    timeout(run, ms) {
      const timer = setTimeout(run, ms);
      scope.add(() => clearTimeout(timer));
      return timer;
    },
    get closed() {
      return closed;
    },
    close() {
      if (closed) return;
      closed = true;
      for (const dispose of disposers.splice(0).reverse()) {
        try {
          dispose();
        } catch (error) {
          console.warn('Closing an account:', error);
        }
      }
    },
  };
  return scope;
}

/** A scope that never closes: what the app itself starts. */
export const appScope = (): Scope => createScope();
