// Release readiness (shared/release-readiness.ts): a release against its
// git tags, read-only. Each row carries its evidence (the commits, the
// branch); nothing is inferred from wording.

import { z } from 'zod';
import { withFeedDaysOff } from '../../../shared/calendar';
import { releaseDaysLeft } from '../../../shared/release-readiness';
import type { McpToolDef } from '../types';
import { compact } from './knowledge';
import { ok, read, tool, type McpToolDeps } from './shared';

export function releaseTools(deps: McpToolDeps): McpToolDef[] {
  const now = deps.now ?? Date.now;
  return [
    tool({
      name: 'release_readiness',
      mode: 'read',
      description:
        "A release's readiness: its Jira fix version against the linked repositories' git tag for it (the release tag, else its newest candidate such as v2.4.0-rc1). `open`: issues in the release not done, with the working days left before its date. `notInTag`: done in Jira but no commit naming it is in the tag (with the unmerged branch its commits are on, when they are). `notInRelease`: named by a commit in the tag, but its fix version is another or none. Also the counts, the next release, and the release notes draft grouped by epic (lines as edited in Relay). Every row has its evidence: commits and branches from git, statuses and versions from Jira.",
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
