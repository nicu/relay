// Main ↔ the read worker (docs/data-layer.md › Read worker), on the channel
// every utility process uses (core/channel.ts). Windows talk to it on ports
// of their own (shared/data/read-worker.ts); main only opens it, tells it
// what only main knows, and hears what windows read. Neither side asks: each
// only tells.

import type { Topic } from '../../shared/data/topics';
import { defineChannel, type ProcessChannel } from '../core/channel';
import type { ReadContext } from './registry';

export const READ_CHANNEL = defineChannel<
  {
    requests: Record<never, never>;
    events: {
      /** First: the database to read (main has opened and migrated it). */
      open: { file: string; context: ReadContext };
      context: { context: ReadContext };
      /** A window's port, moved along with it. */
      port: { window: number };
    };
  },
  {
    requests: Record<never, never>;
    events: {
      /** A window read this topic: main refreshes it if stale (`sync.read`). */
      read: { topic: Topic };
      /** How long a read took here (the load log); it worked. */
      took: { query: string; ms: number };
      /** A read that failed here: main records it (the error log). */
      failed: { query: string; message: string };
    };
  }
>('read');

/** What the worker tells main. */
export type TellMain = ProcessChannel<typeof READ_CHANNEL>['tell'];
