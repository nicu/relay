// The error log (docs/data-layer.md › Error log): what the Errors page,
// `get_errors` and plugins read. Written by `context.errors` only.

import { z } from 'zod';
import { query, typed } from '../../operations';
import { topics } from '../../data/topics';
import { ERROR_SOURCES, type ErrorsPage } from '../../errors';

export const ERROR_QUERIES = {
  /**
   * The error log (docs/data-layer.md › Error log), newest first by when each
   * last happened, a page at a time: by source, since a time, about an issue.
   */
  errors: query({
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
    topic: () => topics.errors(),
  }),
};
