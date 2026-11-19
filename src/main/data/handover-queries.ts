// The handover before the user's own day off (query `handover`,
// shared/handover.ts): the user's open issues, what theirs block, their
// stored events (mentions, comments, assignments), Jira's Development panel
// and their fix versions with Jira's dates, read from what's stored and
// decided by `planHandover`. Answered by main, in a promise, as Triage's
// suggestions are: it needs the calendar and the account.

import { isoDate, type WorkCalendar } from '../../shared/calendar';
import type { IssueDevelopment } from '../../shared/data/models';
import { topics } from '../../shared/data/topics';
import {
  planHandover,
  type HandoverCode,
  type HandoverEvent,
} from '../../shared/handover';
import type { IssueDetailsRepository } from '../db/issue-details';
import type { InboxRepository } from '../db/inbox';
import type { IssueRepository } from '../db/issues';
import type { Queries } from './queries';
import { versionsOf, type StoredVersion } from './release-queries';
import { sameRelease } from '../../shared/release-readiness';

/**
 * What the handover knows of an issue's code and releases: its branch from
 * Jira's Development panel, merged when its pull request is (unknown
 * without one), and its fix versions with Jira's dates.
 */
export function handoverCode(
  development: IssueDevelopment | undefined,
  releases: HandoverCode['releases'] = [],
): HandoverCode | undefined {
  const branch = development?.branches[0]?.name;
  const pulls = development?.pullRequests ?? [];
  const merged = pulls.some((pull) => pull.status === 'merged')
    ? true
    : pulls.some((pull) => pull.status === 'open' || pull.status === 'draft')
      ? false
      : undefined;
  const found: HandoverCode = {
    ...(branch ? { branch } : {}),
    ...(merged !== undefined ? { merged } : {}),
    ...(releases.length ? { releases } : {}),
  };
  return Object.keys(found).length > 0 ? found : undefined;
}

export function createHandoverQueries(deps: {
  issues: Pick<IssueRepository, 'list' | 'byKeys'>;
  events: Pick<InboxRepository, 'eventsOf'>;
  details: Pick<IssueDetailsRepository, 'comments' | 'developments'>;
  /** A project's open versions with their dates (`jira.versions`). */
  versions: (project: string) => readonly StoredVersion[];
  /** Working days and days off, the calendar feed's too. */
  calendar: () => WorkCalendar;
  me: () => string | null;
  /** Someone the app has seen, by account id: whose issue is held up. */
  person: (id: string) => { id: string; name: string } | null;
}): Pick<Queries, 'handover'> {
  return {
    handover: async (params) => {
      const date = params?.date ?? isoDate(new Date());
      const me = deps.me();
      const issues = deps.issues
        .list('assigned')
        .filter((issue) => issue.status.category !== 'done');
      const keys = issues.map((issue) => issue.key);
      // What theirs block, each with its assignee's name as last seen.
      const blocked = [
        ...deps.issues
          .byKeys([...new Set(issues.flatMap((issue) => issue.blocks ?? []))])
          .values(),
      ].map((issue) => {
        const holder = issue.assigneeId && deps.person(issue.assigneeId);
        return holder && !issue.assignee
          ? {
              ...issue,
              assignee: {
                id: holder.id,
                name: holder.name,
                isMe: holder.id === me,
              },
            }
          : issue;
      });

      const events: HandoverEvent[] = [];
      for (const event of deps.events.eventsOf(keys)) {
        const by = event.actor
          ? { id: event.actor.id, name: event.actor.name }
          : undefined;
        if (
          event.type === 'mention' ||
          event.type === 'comment' ||
          event.type === 'assigned'
        ) {
          events.push({
            issueKey: event.issueKey,
            kind: event.type,
            at: event.at,
            ...(by ? { by } : {}),
          });
        }
      }
      // The comments as fetched: the user's own say when they last replied.
      for (const key of keys) {
        for (const comment of deps.details.comments(key)) {
          if (!comment.author) continue;
          events.push({
            issueKey: key,
            kind: 'comment',
            at: comment.createdAt,
            by: { id: comment.author.id, name: comment.author.name },
          });
        }
      }

      const developments = deps.details.developments(keys);
      const code = new Map<string, HandoverCode>();
      for (const issue of issues) {
        const fixVersions = issue.fixVersions ?? [];
        const versions = versionsOf(deps.versions(issue.projectKey), [
          { fixVersions },
        ]);
        const releases = versions.filter((version) =>
          fixVersions.some((name) => sameRelease(name, version.name)),
        );
        const found = handoverCode(developments.get(issue.key), releases);
        if (found) code.set(issue.key, found);
      }

      return {
        data: planHandover({
          date,
          calendar: deps.calendar(),
          me,
          issues,
          blocked,
          events,
          code,
        }),
        syncedAt: null,
        dependsOn: [topics.releases()],
      };
    },
  };
}
