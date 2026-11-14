// Whom stored issues wait on (shared/waiting.ts decides): their records,
// blockers, changes and people's last activity read from relay.db, and the
// last commits product knowledge reported. Synchronous, so the rules
// engine reads it as it gathers facts; Inbox's panel reads it too.

import type { WorkCalendar } from '../../shared/calendar';
import { authorMatcher } from '../../shared/code-authors';
import type { Person } from '../../shared/data/models';
import type { AuthorLastCommit } from '../../shared/knowledge/api';
import type { TriageRecord } from '../../shared/triage/suggest';
import {
  waitingOn,
  type PersonActivity,
  type WaitingIssue,
  type WaitingOn,
} from '../../shared/waiting';
import { statusKind } from '../../shared/workflow';
import type { InboxRepository } from '../db/inbox';
import type { IssueRepository } from '../db/issues';
import type { TriageRepository } from '../db/triage';

export interface WaitingDeps {
  triage: Pick<TriageRepository, 'records' | 'lastActivity'>;
  issues: Pick<IssueRepository, 'byKeys'>;
  inbox: Pick<InboxRepository, 'historyOf'>;
  /** Everyone the app has seen: whom commit authors are. */
  people: () => Person[];
  me: () => string | null;
  calendar: () => WorkCalendar;
  now: () => number;
  /** Each commit author's newest commit, as knowledge last reported. */
  commits: () => readonly AuthorLastCommit[];
}

export type WaitingReader = (keys: readonly string[]) => Map<string, WaitingOn>;

export function createWaitingReader(deps: WaitingDeps): WaitingReader {
  return (keys) => {
    const found = new Map<string, WaitingOn>();
    if (keys.length === 0) return found;
    const me = deps.me();
    const records = deps.triage.records(keys);
    const issues = deps.issues.byKeys([...records.keys()]);
    // Only issues that could wait: in review with someone else, or blocked.
    const candidates = [...records.values()].filter((record) => {
      const issue = issues.get(record.key);
      const reviewing =
        record.status.category !== 'done' &&
        statusKind({ id: '', ...record.status }) === 'inReview' &&
        !!record.assignee &&
        record.assignee.id !== me;
      return reviewing || (issue?.blockedBy?.length ?? 0) > 0;
    });
    if (candidates.length === 0) return found;

    const otherKeys = candidates.flatMap((record) => [
      ...(issues.get(record.key)?.blockedBy ?? []),
      ...(issues.get(record.key)?.blocks ?? []),
    ]);
    const otherRecords = deps.triage.records(otherKeys);
    const otherIssues = deps.issues.byKeys(otherKeys);
    const asWaiting = (
      record: TriageRecord,
      stored = issues.get(record.key) ?? otherIssues.get(record.key),
    ): WaitingIssue => ({
      key: record.key,
      summary: record.summary,
      status: record.status,
      ...(record.assignee ? { assignee: record.assignee } : {}),
      ...(stored?.blockedBy ? { blockedBy: stored.blockedBy } : {}),
      ...(stored?.blocks ? { blocks: stored.blocks } : {}),
      ...(stored?.fixVersions ? { fixVersions: stored.fixVersions } : {}),
    });
    const others = new Map(
      [...otherRecords.values(), ...records.values()].map((record) => [
        record.key,
        asWaiting(record),
      ]),
    );

    // Everyone they might wait on: their Jira activity and newest commit.
    const ids = [
      ...new Set(
        [...records.values(), ...otherRecords.values()].flatMap((record) =>
          record.assignee ? [record.assignee.id] : [],
        ),
      ),
    ];
    const activity = deps.triage.lastActivity(ids);
    const match = authorMatcher(deps.people());
    for (const commit of deps.commits()) {
      const person = match(commit);
      if (!person || !ids.includes(person.id)) continue;
      const one: PersonActivity = activity.get(person.id) ?? {};
      one.commit = Math.max(one.commit ?? 0, commit.at);
      activity.set(person.id, one);
    }

    const events = new Map<
      string,
      ReturnType<WaitingDeps['inbox']['historyOf']>
    >();
    for (const event of deps.inbox.historyOf(candidates.map((r) => r.key))) {
      const list = events.get(event.issueKey) ?? [];
      list.push(event);
      events.set(event.issueKey, list);
    }
    const calendar = deps.calendar();
    const now = deps.now();
    for (const record of candidates) {
      const waiting = waitingOn({
        issue: others.get(record.key)!,
        me,
        others,
        events: events.get(record.key) ?? [],
        activity: (id) => activity.get(id) ?? {},
        calendar,
        now,
      });
      if (waiting) found.set(record.key, waiting);
    }
    return found;
  };
}

/**
 * The last commits product knowledge reported, kept for synchronous reads
 * (the rules engine): read again whenever knowledge changes.
 */
export function createCommitActivity(
  read: () => Promise<{ data: AuthorLastCommit[] }>,
) {
  let last: readonly AuthorLastCommit[] = [];
  const refresh = async () => {
    try {
      last = (await read()).data;
    } catch {
      // Knowledge not running or not read yet: Jira activity alone.
    }
  };
  return { refresh, current: () => last };
}
