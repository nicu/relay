import { topics } from '../../shared/data/topics';
import type { MentionRepository } from '../db/mentions';
import { errorRefs, type ErrorLog } from '../errors/log';
import type { SearchRepository } from '../db/search';
import type { SyncEngine } from '../sync/engine';
import { errorMessage } from '../../shared/errors';

/** Issues rebuilt per tick, per index: a tick never holds main up for long. */
export const INDEX_CHUNK = 100;

interface IndexingDeps {
  sync: Pick<SyncEngine, 'onChanged' | 'changed'>;
  search: Pick<SearchRepository, 'catchUp'>;
  mentions: Pick<MentionRepository, 'catchUp'>;
  errors: Pick<ErrorLog, 'record'>;
  /** The next tick (`setImmediate`; a test runs them by hand). */
  schedule?: (work: () => void) => void;
}

/**
 * Keeps search's index and backlinks up with what changed
 * (docs/data-layer.md › Search): after each committed change, and at
 * start, a chunk of issues per tick until none are left, then `search`
 * announced so windows read the finished index. Reads never index, so they
 * can run on a read-only connection.
 */
export function registerIndexing({
  sync,
  search,
  mentions,
  errors,
  schedule = (work) => setImmediate(work),
}: IndexingDeps) {
  let running = false;
  let rebuilt = false;
  const tick = () => {
    try {
      // Both every tick: neither waits on the other. A full chunk may
      // have more behind it.
      const searched = search.catchUp(INDEX_CHUNK);
      const mentioned = mentions.catchUp(INDEX_CHUNK);
      if (searched + mentioned > 0) rebuilt = true;
      if (searched === INDEX_CHUNK || mentioned === INDEX_CHUNK) {
        schedule(tick);
        return;
      }
    } catch (error) {
      // Stopped until the next change: what's indexed stays searchable.
      errors.record({
        source: 'sync',
        command: 'search index',
        message: `Search couldn’t index the latest changes: ${errorMessage(error)}`,
        ref: errorRefs.indexing,
      });
    }
    running = false;
    if (rebuilt) {
      rebuilt = false;
      sync.changed([topics.search()]);
    }
  };
  const start = () => {
    if (running) return;
    running = true;
    schedule(tick);
  };
  sync.onChanged((changed) => {
    // Its own announcement: nothing new to index.
    if (changed.length === 1 && changed[0] === topics.search()) return;
    start();
  });
  start();
  return { start };
}
