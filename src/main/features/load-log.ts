import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import type { AppContext } from '../core/context';
import type { Database } from '../db/database';
import { recordTables } from '../db/tables';
import { createLoadMeter } from '../sync/load';

/** How often the load log writes a line, while changes come. */
const EVERY_SECONDS = 2;

/**
 * The load log (docs/data-layer.md › Load log): while sync changes data,
 * one `[load]` line every 2 s (`console.debug`) of what it cost the
 * windows. Made before the features it counts: they're handed `announced`
 * and `read`; `watch` starts it once sync exists.
 */
export function registerLoadLog({ stores, scope }: AppContext) {
  const meter = createLoadMeter();
  stores.subscribe((id) => meter.store(id));
  return {
    announced: meter.announced,
    /** A read answered on main. */
    read: (query: string, ms: number) => meter.read(query, ms, 'main'),
    /** A read answered by the read worker (features/read-worker.ts). */
    readInWorker: (query: string, ms: number) =>
      meter.read(query, ms, 'worker'),
    /** Other work on main's thread, by name (a rules run). */
    worked: meter.worked,
    /**
     * The account's connection: each committed write, and its listeners'
     * time. Stops with the account's scope (a switch).
     */
    watch(db: Database) {
      recordTables(db).onWritten(meter.committed);
      recordTables(db).timeListeners(meter.listened);
      const delay = monitorEventLoopDelay({ resolution: 10 });
      delay.enable();
      let used = performance.eventLoopUtilization();
      scope.add(() => delay.disable());
      const timer = scope.interval(() => {
        const since = performance.eventLoopUtilization(used);
        used = performance.eventLoopUtilization();
        // Nanoseconds; the resolution is counted in, so take it off.
        const line = meter.report(EVERY_SECONDS, {
          max: Math.max(0, delay.max / 1e6 - 10),
          p99: Math.max(0, delay.percentile(99) / 1e6 - 10),
          busy: since.active,
        });
        delay.reset();
        if (line) console.debug(line);
      }, EVERY_SECONDS * 1000);
      timer.unref();
    },
  };
}

export type LoadLog = ReturnType<typeof registerLoadLog>;
