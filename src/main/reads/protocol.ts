// Main ↔ the read worker (docs/data-layer.md › Read worker). Windows talk
// to it on ports of their own (shared/data/read-worker.ts); main only opens
// it, tells it what only main knows, and hears what windows read.

import type { Topic } from '../../shared/data/topics';
import type { ReadContext } from './registry';

export type ToReadWorker =
  /** First: the database to read (main has opened and migrated it). */
  | { type: 'open'; file: string; context: ReadContext }
  | { type: 'context'; context: ReadContext }
  /** A window's port, transferred with this message. */
  | { type: 'port'; window: number };

export type FromReadWorker =
  /** A window read this topic: main refreshes it if stale (`sync.read`). */
  | { type: 'read'; topic: Topic }
  /** How long a read took here (the load log); it worked. */
  | { type: 'took'; query: string; ms: number }
  /** A read that failed here: main records it (the error log). */
  | { type: 'failed'; query: string; message: string };
