import type { MentionRepository } from '../db/mentions';
import { errorRefs, type ErrorLog } from '../errors/log';
import type { SearchRepository } from '../db/search';
import { errorMessage } from '../../shared/errors';

/** Issues rebuilt per tick, per index: a tick never holds main up for long. */
export const INDEX_CHUNK = 100;

interface IndexingDeps {
  /**
   * Calls back after a committed write marked issues to index again (the
   * triggers fill `issue_search_dirty`, `issue_mentions_dirty`).
   */
  marked: (listener: () => void) => void;
  search: Pick<SearchRepository, 'catchUp'>;
  mentions: Pick<MentionRepository, 'catchUp'>;
  errors: Pick<ErrorLog, 'record'>;
  /** The next tick (`setImmediate`; a test runs them by hand). */
  schedule?: (work: () => void) => void;
}

/**
 * Keeps search's index and backlinks up with what changed
 * (docs/data-layer.md › Search): after a write marks issues to index again,
 * and at start, a chunk of issues per tick until none are left; windows
 * hear the index's tables as each chunk commits. Reads never index, so they
 * can run on a read-only connection.
 */
export function registerIndexing({
  marked,
  search,
  mentions,
  errors,
  schedule = (work) => setImmediate(work),
}: IndexingDeps) {
  let running = false;
  const tick = () => {
    try {
      // Both every tick: neither waits on the other. A full chunk may
      // have more behind it.
      const searched = search.catchUp(INDEX_CHUNK);
      const mentioned = mentions.catchUp(INDEX_CHUNK);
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
  };
  const start = () => {
    if (running) return;
    running = true;
    schedule(tick);
  };
  // Its own chunks empty the marks: that write starts nothing (running),
  // or, once done, one tick that finds none left.
  marked(start);
  start();
  return { start };
}
