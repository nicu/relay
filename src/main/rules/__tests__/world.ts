// A rules service on a real schema, with a clock the test moves: what the
// service tests set up. Rows are read back as the app stores them.

import type { UpcomingRelease } from '../../../shared/release-readiness';
import type { Standup } from '../../../shared/standup';
import { addDays, startOfWeek } from '../../../shared/calendar';
import type { Topic } from '../../../shared/data/topics';
import { topics } from '../../../shared/data/topics';
import type {
  Action,
  Condition,
  Conditions,
  Rule,
  RuleWhen,
} from '../../../shared/rules/model';
import {
  DEFAULT_PREFERENCES,
  type Preferences,
} from '../../../shared/settings';
import { testDatabase } from '../../../test/db';
import { createInboxRepository, type StoredEvent } from '../../db/inbox';
import { createIssueRepository, type IssueRow } from '../../db/issues';
import { createNotificationRepository } from '../../db/notifications';
import { createRulesRepository } from '../../db/rules';
import { createSyncStateRepository } from '../../db/sync-state';
import { createWorkedOnRepository } from '../../db/worked-on';
import { createWorklogRepository } from '../../db/worklogs';
import type { AssistantRequest } from '../effects';
import { createRulesService, type PendingNotification } from '../service';

export const ME = 'me-1';
export const OTHER = { id: 'other-1', name: 'Ana' };
/** A Wednesday, noon. */
export const NOW = new Date(2026, 2, 11, 12).getTime();
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export const IN_PROGRESS = {
  id: '2',
  name: 'In Progress',
  category: 'indeterminate',
} as const;
export const IN_REVIEW = {
  id: '3',
  name: 'In Review',
  category: 'indeterminate',
} as const;
export const DONE = { id: '4', name: 'Done', category: 'done' } as const;

const NO_CONDITIONS: Conditions = { match: 'all', conditions: [] };

export const ANY_CHANGE: Condition = {
  field: 'change',
  op: 'is',
  value: ['any'],
};
export const COMMENT: Condition = {
  field: 'change',
  op: 'is',
  value: ['comment'],
};
export const STATUS_CHANGE: Condition = {
  field: 'change',
  op: 'is',
  value: ['status'],
};
export const IN_REVIEW_NOW: Condition = {
  field: 'status',
  op: 'is',
  value: [{ id: IN_REVIEW.id, name: IN_REVIEW.name }],
};

const all = (conditions: Condition[]): Conditions => ({
  match: 'all',
  conditions,
});

interface RuleSpec {
  id: string;
  then: Action[];
  name?: string;
  enabled?: boolean;
  stop?: boolean;
}

const rule = (
  when: RuleWhen,
  spec: RuleSpec,
  event: Condition[],
  conditions: Condition[],
): Rule => ({
  id: spec.id,
  name: spec.name ?? spec.id,
  enabled: spec.enabled ?? true,
  when,
  event: event.length > 0 ? all(event) : NO_CONDITIONS,
  if: conditions.length > 0 ? all(conditions) : NO_CONDITIONS,
  then: spec.then,
  options: { stopOnMatch: spec.stop ?? false },
});

export const changeRule = (
  spec: RuleSpec & { event?: Condition[]; on?: Condition[] },
) => rule({ kind: 'change' }, spec, spec.event ?? [ANY_CHANGE], spec.on ?? []);

export const stateRule = (spec: RuleSpec & { when: Condition[] }) =>
  rule({ kind: 'state' }, spec, [], spec.when);

export const dayRule = (spec: RuleSpec & { when: Condition[] }) =>
  rule({ kind: 'day' }, spec, [], spec.when);

/** Every day at noon, by default. */
export const summaryRule = (
  spec: RuleSpec & { when?: Condition[]; at?: string },
) =>
  rule(
    {
      kind: 'summary',
      days: [0, 1, 2, 3, 4, 5, 6],
      at: spec.at ?? '12:00',
    },
    spec,
    [],
    spec.when ?? [],
  );

export const INBOX: Action = { do: 'needs_me', reason: 'Look' };

type Status = {
  id: string;
  name: string;
  category: IssueRow['status_category'];
};

export function issueRow(
  key: string,
  fields: {
    status?: Status;
    assignee?: string;
    updatedAt?: number;
    fixVersions?: string[];
  } = {},
): IssueRow {
  const status = fields.status ?? IN_PROGRESS;
  return {
    key,
    id: key.replace(/\D/g, ''),
    project_key: key.split('-')[0],
    summary: `${key} summary`,
    status_id: status.id,
    status_name: status.name,
    status_category: status.category,
    issue_type: 'Task',
    parent_key: null,
    parent_summary: null,
    epic_key: null,
    epic_summary: null,
    assignee_id: fields.assignee ?? ME,
    created_at: NOW - 30 * DAY,
    updated_at: fields.updatedAt ?? NOW - HOUR,
    raw: fields.fixVersions
      ? JSON.stringify({
          fields: { fixVersions: fields.fixVersions.map((name) => ({ name })) },
        })
      : '{}',
  };
}

export function createWorld(preferences: Partial<Preferences> = {}) {
  const db = testDatabase();
  const rules = createRulesRepository(db);
  const inbox = createInboxRepository(db);
  const issues = createIssueRepository(db);
  const worklogs = createWorklogRepository(db);
  const workedOn = createWorkedOnRepository(db);
  const syncState = createSyncStateRepository(db);
  const notifications = createNotificationRepository(db);

  const clock = { now: NOW };
  const prefs = { ...DEFAULT_PREFERENCES, ...preferences };
  const shown: PendingNotification[][] = [];
  const drafts: AssistantRequest[] = [];
  /** Each day's standup notes; a day not here has nothing to report. */
  const standups = new Map<string, Standup>();
  /** The upcoming releases, soonest first, as query `releases` gives them. */
  const releases: UpcomingRelease[] = [];
  let account: string | null = ME;

  const service = createRulesService({
    db,
    rules,
    inbox,
    issues,
    worklogs,
    workedOn,
    syncState,
    notifications,
    me: () => account,
    testField: () => null,
    preferences: () => prefs,
    notify: (batch) => shown.push(batch),
    now: () => clock.now,
    releases: () => releases,
    standup: (date) =>
      standups.get(date) ?? {
        date,
        previous: null,
        yesterday: [],
        today: [],
        blockers: [],
        empty: 'No activity in the last 14 days',
      },
  });
  service.onDrafts((requests) => drafts.push(...requests));

  let eventCount = 0;
  const event = (
    key: string,
    fields: Partial<StoredEvent> = {},
  ): StoredEvent => {
    eventCount += 1;
    const stored: StoredEvent = {
      id: `event-${eventCount}`,
      issueKey: key,
      type: 'comment',
      actor: { id: OTHER.id, name: OTHER.name },
      at: clock.now,
      ...fields,
    };
    inbox.upsertEvents([stored]);
    return stored;
  };

  return {
    db,
    rules,
    inbox,
    issues,
    worklogs,
    workedOn,
    syncState,
    notifications,
    service,
    clock,
    prefs,
    shown,
    drafts,
    standups,
    releases,
    event,
    /** Signs out: rules don't run without an account. */
    signOut: () => {
      account = null;
    },
    /** One issue the user is involved in, as it stands now. */
    issue: (key: string, fields?: Parameters<typeof issueRow>[1]) =>
      issues.addToList('involved', [issueRow(key, fields)]),
    /** Logs time on a day, in a week that counts as synced. */
    logTime: (day: string, seconds: number) => {
      const week = startOfWeek(day);
      const topic: Topic = topics.worklogs(week);
      syncState.markSynced(topic, clock.now);
      const started = new Date(`${day}T10:00:00`).getTime();
      worklogs.replaceWeek(
        week,
        seconds === 0
          ? []
          : [
              {
                id: `log-${day}`,
                week,
                issue_key: 'PAY-1',
                issue_summary: 'PAY-1 summary',
                epic_key: null,
                epic_summary: null,
                started_at: started,
                seconds,
                comment: null,
                raw: '{}',
              },
            ],
      );
    },
    /** Every week the day rules read counts as synced, with nothing logged. */
    syncWeeks: () => {
      for (const week of service.checkedWeeks()) {
        syncState.markSynced(topics.worklogs(week), clock.now);
      }
    },
    /** What the run log holds, oldest first. */
    runLog: () =>
      db
        .prepare('SELECT trigger, source, dry_run FROM rule_runs ORDER BY id')
        .all() as { trigger: string; source: string; dry_run: number }[],
    level: (id: string) => rules.levels().get(id)?.level,
    /** Subjects a rule's item holds for. */
    holding: (ruleId: string) =>
      rules
        .matches()
        .filter((m) => m.ruleId === ruleId && m.active)
        .map((m) => m.subject),
    openAsks: () => rules.asks().filter((a) => a.resolvedAt === null),
  };
}

export type World = ReturnType<typeof createWorld>;

/** The day before, as `dayFacts` reads it: yesterday's ISO date. */
export const yesterday = () => addDays('2026-03-11', -1);
