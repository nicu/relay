// The handover before the user's own day off (query `handover`,
// shared/handover.ts): the user's open issues, what theirs block, their
// stored events (mentions, comments, assignments), Jira's Development panel
// and product knowledge's commits, files and releases, read from what's
// stored and decided by `planHandover`. Answered by main, not the read
// worker: it needs the calendar, the account and product knowledge's process.

import { isoDate, type WorkCalendar } from '../../shared/calendar';
import type { IssueDevelopment, Snapshot } from '../../shared/data/models';
import { topics } from '../../shared/data/topics';
import {
  planHandover,
  type HandoverCode,
  type HandoverEvent,
} from '../../shared/handover';
import type { IssueCode } from '../../shared/knowledge/api';
import type { IssueDetailsRepository } from '../db/issue-details';
import type { InboxRepository } from '../db/inbox';
import type { IssueRepository } from '../db/issues';
import type { Queries } from './queries';

/** Retest hints kept per issue: the closest few, never a list to wade through. */
const RETEST_HINTS = 3;

/**
 * What the handover knows of an issue's code: its branch from Jira's
 * Development panel; merged when its pull request is, or when every commit
 * product knowledge links to it is on the default branch; closed issues
 * whose commits changed the same files; its releases with their dates.
 */
/**
 * Merged when a pull request is, not when one is still open; else when
 * every commit is on the default branch; unknown without either.
 */
function mergedOf(
  pulls: IssueDevelopment['pullRequests'],
  commits: IssueCode['commits'],
): boolean | undefined {
  if (pulls.some((pull) => pull.status === 'merged')) return true;
  if (pulls.some((pull) => pull.status === 'open' || pull.status === 'draft'))
    return false;
  if (commits.length === 0) return undefined;
  return commits.every((commit) => commit.merged);
}

export function handoverCode(
  development: IssueDevelopment | undefined,
  code: IssueCode | null | undefined,
): HandoverCode | undefined {
  const branch = development?.branches[0]?.name;
  const pulls = development?.pullRequests ?? [];
  const commits = code?.commits ?? [];
  const merged = mergedOf(pulls, commits);
  const retest = (code?.related ?? [])
    .filter(
      (related) =>
        related.why.includes('files') && related.issue.category === 'done',
    )
    .slice(0, RETEST_HINTS)
    .map((related) => related.issue.key);
  const releases = code?.releases ?? [];
  const found: HandoverCode = {
    ...(branch ? { branch } : {}),
    ...(merged !== undefined ? { merged } : {}),
    ...(retest.length ? { retest } : {}),
    ...(releases.length ? { releases } : {}),
  };
  return Object.keys(found).length > 0 ? found : undefined;
}

export function createHandoverQueries(deps: {
  issues: Pick<IssueRepository, 'list' | 'byKeys'>;
  events: Pick<InboxRepository, 'eventsOf'>;
  details: Pick<IssueDetailsRepository, 'comments' | 'developments'>;
  /** Product knowledge's commits, files and releases (`knowledgeIssueCode`). */
  issueCode: (key: string) => Promise<Snapshot<IssueCode | null>>;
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
      // Knowledge not running or not read yet: Jira's panel alone.
      const known = await Promise.all(
        keys.map((key) =>
          deps
            .issueCode(key)
            .then((snapshot) => snapshot.data)
            .catch(() => null),
        ),
      );
      const code = new Map<string, HandoverCode>();
      keys.forEach((key, i) => {
        const found = handoverCode(developments.get(key), known[i]);
        if (found) code.set(key, found);
      });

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
        dependsOn: [topics.knowledge()],
      };
    },
  };
}
