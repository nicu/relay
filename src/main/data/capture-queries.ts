// Captures' reads (docs/plans/capture.md), for the window's Inbox and rail,
// MCP's `capture_list` / `capture_get` and skills: SQLite only, plain text.

import { captureSummary } from '../../shared/capture';
import type { CaptureRepository } from '../db/captures';
import type { Queries } from './queries';

/** Most captures a list read gives. */
export const CAPTURES_PAGE = 200;

export function createCaptureQueries({
  captures,
}: {
  captures: CaptureRepository;
}): Pick<Queries, 'captures' | 'capture'> {
  return {
    captures: (params) => ({
      data: captures
        .list({
          issueKey: params?.issueKey?.trim().toUpperCase() || undefined,
          limit: Math.min(
            Math.max(params?.limit ?? CAPTURES_PAGE, 1),
            CAPTURES_PAGE,
          ),
        })
        .map(captureSummary),
      syncedAt: null,
    }),
    capture: ({ id }) => ({ data: captures.get(id), syncedAt: null }),
  };
}
