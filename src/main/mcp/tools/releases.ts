// Release readiness (shared/release-readiness.ts), read-only: one project's
// release, one release across every project it's in
// (docs/plans/releases.md), or the Releases page's shipped, current and next
// (docs/plans/releases-page.md). Each open row carries its evidence (its status);
// nothing is inferred from wording.

import { z } from 'zod';
import { withFeedDaysOff } from '../../../shared/calendar';
import { releaseList } from '../../../shared/data/queries';
import { topics } from '../../../shared/data/topics';
import { releaseDaysLeft, releaseKey } from '../../../shared/release-readiness';
import { releaseWorkingDays } from '../../../shared/release-schedule';
import type { McpToolDef } from '../types';
import { online } from './issue-helpers';
import { FIRST_FETCH_WAIT } from './issue-reads';
import { compact, fail, ok, read, tool, type McpToolDeps } from './shared';

/**
 * A release across projects; the first time, waits briefly for Jira so a
 * first question doesn't answer from an empty list.
 */
async function freshRelease(deps: McpToolDeps, release: string) {
  let snapshot = read(deps, 'releasePage', { release });
  if (snapshot.syncedAt === null && online(deps)) {
    await Promise.race([
      deps.sync
        .refresh(topics.list(releaseList(releaseKey(release))))
        .catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, FIRST_FETCH_WAIT)),
    ]);
    snapshot = read(deps, 'releasePage', { release });
  }
  return snapshot;
}

export function releaseTools(deps: McpToolDeps): McpToolDef[] {
  const now = deps.now ?? Date.now;
  return [
    tool({
      name: 'get_release_readiness',
      effect: 'read',
      description:
        "A release's readiness, from Jira. With `project`: that project's fix version, its date and the working days left before it, `open` (the issues in the release not done, each with its status), how many are `done` of the `total`, the next release, and the release notes draft grouped by epic (lines as edited in Relay). Without `project`: the release across every project it's in (`4.2` and `v4.2.0` are the same release): each project's readiness as above but the notes, the totals, the earliest and latest dates, and the working days left to the earliest; the first time, it waits briefly for Jira. Without `release` either: each release line's (`BE`, `FE`) shipped (`recent`), current and next version by semantic versioning, merged across projects, listed in date order, each with its role, date, projects, `open`, `done`, `total` and working days left (negative: late): what just shipped and what makes which cut.",
      input: {
        project: z
          .string()
          .min(1)
          .optional()
          .describe('Project key, e.g. PAY. Leave out for every project.'),
        release: z
          .string()
          .min(1)
          .optional()
          .describe(
            'The fix version, as Jira names it, e.g. 2.4.0. Leave out (with no project) for the shipped, current and next releases.',
          ),
      },
      run: async ({ project, release }) => {
        const prefs = deps.stores.get('app.preferences');
        const feed = deps.stores.get('calendar.feed');
        const calendar = withFeedDaysOff(prefs, feed?.daysOff ?? []);
        if (!release) {
          if (project) return fail('Name the release to read one project’s.');
          const lanes = read(deps, 'releaseLanes', {}).data;
          return ok({
            releases: lanes.map((lane) => {
              const page = read(deps, 'releasePage', { release: lane.name });
              return {
                release: lane.name,
                role: lane.role,
                released: lane.released,
                date: lane.date,
                projects: lane.projects,
                open: page.data.open,
                done: page.data.done,
                total: page.data.total,
                workingDaysLeft: lane.released
                  ? undefined
                  : releaseWorkingDays(lane, now(), calendar),
                syncedAt: page.syncedAt,
              };
            }),
          });
        }
        if (!project) {
          const across = await freshRelease(deps, release);
          return ok({
            ...(compact(across.data) as object),
            workingDaysLeft: releaseDaysLeft(
              across.data.first,
              now(),
              calendar,
            ),
            syncedAt: across.syncedAt,
          });
        }
        const { data, syncedAt } = read(deps, 'releaseReadiness', {
          project: project.toUpperCase(),
          release,
        });
        const daysLeft = releaseDaysLeft(data.readiness.date, now(), calendar);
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
