import type { Topic } from '../../shared/data/topics';

/** How main's event loop fared, in ms. */
export interface LoopDelay {
  /** The longest it was held up, and the 99th percentile. */
  max: number;
  p99: number;
  /** Time it was busy (event loop utilization), of the stretch reported. */
  busy: number;
}

/** What a stretch of time cost, read by `report`. */
/** Where a read ran: main's thread, or the read worker's process. */
type Where = 'main' | 'worker';

interface Reads {
  count: number;
  ms: number;
  max: number;
}

const ms = (value: number) =>
  `${value < 10 ? value.toFixed(1) : Math.round(value)} ms`;

/**
 * Counts what changes cost the windows (docs/data-layer.md › Load log):
 * changes committed, the broadcasts they became, the reads the windows made
 * and their time on main's thread, store updates, and main's stalls. Each
 * `report` gives one line of what happened since the last, or null when
 * nothing changed: reads alone (a page shown) aren't a sync's.
 */
export function createLoadMeter() {
  let commits = 0;
  let commitTopics = 0;
  let broadcasts = 0;
  let broadcastTopics = 0;
  let listenersMs = 0;
  let reads = new Map<string, Reads>();
  let work = new Map<string, Reads>();
  let stores = new Map<string, number>();

  const reset = () => {
    commits = commitTopics = broadcasts = broadcastTopics = listenersMs = 0;
    reads = new Map();
    work = new Map();
    stores = new Map();
  };

  return {
    /** A change committed (`sync.onChanged`), its related topics included. */
    committed(topics: Topic[]) {
      commits++;
      commitTopics += topics.length;
    },
    /** Main-side listeners' time for one change (`timeListeners`). */
    listened(ms: number) {
      listenersMs += ms;
    },
    /** A `data:changed` broadcast that went to the windows. */
    announced(topics: readonly string[]) {
      broadcasts++;
      broadcastTopics += topics.length;
    },
    /** A window's `data:read`, and its time on main's thread. */
    read(query: string, took: number, where: Where = 'main') {
      const key = `${where}:${query}`;
      const seen = reads.get(key) ?? { count: 0, ms: 0, max: 0 };
      seen.count++;
      seen.ms += took;
      seen.max = Math.max(seen.max, took);
      reads.set(key, seen);
    },
    /**
     * Other work on main's thread, by name (a rules run): what a stall is
     * spent on when it isn't a read or a listener.
     */
    worked(name: string, took: number) {
      const seen = work.get(name) ?? { count: 0, ms: 0, max: 0 };
      seen.count++;
      seen.ms += took;
      seen.max = Math.max(seen.max, took);
      work.set(name, seen);
    },
    /** A store set (each one sent to every window). */
    store(id: string) {
      stores.set(id, (stores.get(id) ?? 0) + 1);
    },
    /** One line of the last `seconds`, then counting starts again. */
    report(seconds: number, loop: LoopDelay): string | null {
      if (commits === 0 && broadcasts === 0 && work.size === 0) {
        reset();
        return null;
      }
      // Reads on main hold it up; the read worker's don't (reads/).
      const readsOn = (where: Where) => {
        const own = [...reads]
          .filter(([key]) => key.startsWith(`${where}:`))
          .map(([key, r]) => [key.slice(where.length + 1), r] as const);
        const total = own.reduce((sum, [, r]) => sum + r.ms, 0);
        const count = own.reduce((sum, [, r]) => sum + r.count, 0);
        const top = own
          .sort(([, a], [, b]) => b.ms - a.ms)
          .slice(0, 3)
          .map(
            ([query, r]) =>
              `${query} ${r.count}× ${ms(r.ms)}, max ${ms(r.max)}`,
          );
        const words =
          `${count} reads, ${ms(total)} ${where === 'main' ? 'on main' : 'in the worker'}` +
          (top.length ? ` (${top.join('; ')})` : '');
        return { count, total, words };
      };
      const onMain = readsOn('main');
      const inWorker = readsOn('worker');
      const readMs = onMain.total;
      const workMs = [...work.values()].reduce((sum, w) => sum + w.ms, 0);
      const workList = [...work]
        .sort(([, a], [, b]) => b.ms - a.ms)
        .map(
          ([name, w]) => `${name} ${w.count}× ${ms(w.ms)}, max ${ms(w.max)}`,
        );
      const storeList = [...stores]
        .sort(([, a], [, b]) => b - a)
        .map(([id, count]) => `${id} ${count}×`);
      const line =
        `[load] ${seconds}s: ${commits} changes (${commitTopics} topics)` +
        ` → ${broadcasts} broadcasts (${broadcastTopics} topics)` +
        ` → ${onMain.words}` +
        (inWorker.count ? ` + ${inWorker.words}` : '') +
        ` | listeners ${ms(listenersMs)}` +
        (workList.length ? ` | ${workList.join('; ')}` : '') +
        (storeList.length ? ` | stores: ${storeList.join(', ')}` : '') +
        ` | main busy ${ms(loop.busy)} (other: Jira parsing, mapping, writes ~${ms(Math.max(0, loop.busy - readMs - listenersMs - workMs))})` +
        ` | stalled up to ${ms(loop.max)}, p99 ${ms(loop.p99)}`;
      reset();
      return line;
    },
  };
}

export type LoadMeter = ReturnType<typeof createLoadMeter>;
