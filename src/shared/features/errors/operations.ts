// The error log (docs/data-layer.md › Error log): what the Errors page,
// `get_errors` and plugins read. Written by `context.errors` only.

import { z } from 'zod';
import { windowOnly } from '../../access';
import { command, mutation, noInput, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import { ERROR_SOURCES, type ErrorsPage } from '../../errors';

const ids = z.array(z.number());

export const ERROR_COMMANDS = {
  /** Copies one error's details as text, for a bug report. */
  'errors.copy': command({
    host: 'main',
    title: 'Copy error details',
    input: z.object({ id: z.number() }),
  }),
  /** Empties the error log. */
  'errors.clear': command({
    host: 'main',
    title: 'Clear error log',
    palette: { section: 'app', keywords: 'errors empty delete' },
    input: noInput,
  }),
  /** Drops these errors from the log. */
  'errors.delete': command({
    host: 'main',
    title: 'Delete errors',
    input: z.object({ ids }),
  }),
  /** Every error has been seen: the sidebar's count goes (the page's visit). */
  'errors.markSeen': command({
    host: 'main',
    title: 'Mark errors as seen',
    input: noInput,
  }),
  /** The selected error's issue, in its tab. */
  'errors.openIssue': command({
    host: 'window',
    title: 'Open issue',
    palette: { appliesTo: 'error', single: true },
    input: noInput,
  }),
  /** Tries the selected error's change again (`outbox.retry`). */
  'errors.retryChange': command({
    host: 'window',
    title: 'Retry change',
    palette: { appliesTo: 'error', single: true, keywords: 'again send' },
    input: noInput,
  }),
  /** Discards the selected error's change (`outbox.discard`). */
  'errors.discardChange': command({
    host: 'window',
    title: 'Discard change',
    palette: { appliesTo: 'error', single: true, keywords: 'drop' },
    input: noInput,
  }),
  /** Restarts the selected error's plugin (`plugins.restart`). */
  'errors.restartPlugin': command({
    host: 'window',
    title: 'Restart plugin',
    palette: { appliesTo: 'error', single: true },
    input: noInput,
  }),
  /** Copies the selected error's details (`errors.copy`). */
  'errors.copySelected': command({
    keys: 'Mod+C',
    host: 'window',
    title: 'Copy error details',
    palette: { appliesTo: 'error', single: true, keywords: 'report bug' },
    input: noInput,
  }),
  /** Drops the selected errors from the log (`errors.delete`). */
  'errors.deleteSelected': command({
    keys: 'Mod+Backspace',
    host: 'window',
    title: 'Delete error',
    palette: { appliesTo: 'error', keywords: 'remove clear dismiss forget' },
    input: noInput,
  }),
};

// The error log (local only, undoable; docs/data-layer.md › Error log).
export const ERROR_MUTATIONS = {
  /** Drops these errors; undo puts them back as they were. */
  errorDelete: mutation({
    access: windowOnly('local', 'records'),
    input: z.object({ ids }),
    touches: [topics.errors()],
  }),
  /** Drops every error kept now; undo puts them back. */
  errorsClear: mutation({
    access: windowOnly('local', 'records'),
    input: z.object({}),
    touches: [topics.errors()],
  }),
};

export const ERROR_QUERIES = {
  /**
   * The error log (docs/data-layer.md › Error log), newest first by when each
   * last happened, a page at a time: by source, since a time, about an issue.
   */
  errors: query({
    worker: true,
    access: 'read',
    input: z.object({
      /** That one error alone. */
      id: z.number().optional(),
      source: z.enum(ERROR_SOURCES).optional(),
      /** Only those that last happened at or after this (epoch ms). */
      since: z.number().optional(),
      /** Only those about this issue. */
      key: z.string().optional(),
      /** The page after the one that ended with this id. */
      before: z.number().optional(),
      /** At most this many; clamped by the read (default and cap: ERRORS_PAGE). */
      limit: z.number().optional(),
    }),
    output: typed<ErrorsPage>(),
    reads: ['error_log'],
    topic: () => topics.errors(),
  }),
};
