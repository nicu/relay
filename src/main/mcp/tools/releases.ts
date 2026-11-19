// Release readiness (shared/release-readiness.ts): a release against its
// git tags, read-only. Each row carries its evidence (the commits, the
// branch); nothing is inferred from wording.

import { z } from 'zod';
import { withFeedDaysOff } from '../../../shared/calendar';
import { releaseDaysLeft } from '../../../shared/release-readiness';
import type { McpToolDef } from '../types';
import { compact, ok, read, tool, type McpToolDeps } from './shared';

export function releaseTools(deps: McpToolDeps): McpToolDef[] {
  const now = deps.now ?? Date.now;
  return [
    tool({
      name: 'release_readiness',
      mode: 'read',
      description:
        "A release's readiness, from Jira: its fix version's date and the working days left before it, `open` (the issues in the release not done, each with its status), how many are `done` of the `total`, the next release, and the release notes draft grouped by epic (lines as edited in Relay).",
      input: {
        project: z.string().min(1).describe('Project key, e.g. PAY.'),
        release: z
          .string()
          .min(1)
          .describe('The fix version, as Jira names it, e.g. 2.4.0.'),
      },
      run: async ({ project, release }) => {
        const { data, syncedAt } = await read(deps, 'releaseReadiness', {
          project: project.toUpperCase(),
          release,
        });
        const prefs = deps.stores.get('app.preferences');
        const feed = deps.stores.get('calendar.feed');
        const daysLeft = releaseDaysLeft(
          data.readiness.date,
          now(),
          withFeedDaysOff(prefs, feed?.daysOff ?? []),
        );
        return ok({
          ...(compact(data.readiness) as object),
          workingDaysLeft: daysLeft,
          notes: compact(data.notes),
          syncedAt,
        });
      },
    }),
  ];
}
