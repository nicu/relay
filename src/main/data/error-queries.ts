// The error log's read (docs/data-layer.md › Error log), for the Errors page,
// `get_errors` and plugins: SQLite only, written by `context.errors`.

import type { ErrorLogRepository } from '../db/error-log';
import type { Queries } from './queries';

export function createErrorQueries({
  errors,
}: {
  errors: ErrorLogRepository;
}): Pick<Queries, 'errors'> {
  return {
    errors: (query) => ({
      data: { ...errors.list(query ?? {}), total: errors.count() },
      syncedAt: null,
    }),
  };
}
