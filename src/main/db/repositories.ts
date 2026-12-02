// The repositories that need nothing but their database, made once per
// connection (docs/data-layer.md › SQLite): main's and the read worker's
// each get their own, and every query, mutation and feature on that
// connection shares them. Repositories that take more (the issues' freshness,
// search's context, an injected clock) are made where that comes from.

import { createActivityRepository } from './activity';
import { createChangeSetRepository } from './change-sets';
import { createConversationsRepository } from './conversations';
import type { Database } from './database';
import { createDecisionRepository } from './decisions';
import { createErrorLogRepository } from './error-log';
import { createInboxRepository } from './inbox';
import { createIssueDetailsRepository } from './issue-details';
import { createIssueLinkRepository } from './issue-links';
import { createMentionRepository } from './mentions';
import { createNotificationRepository } from './notifications';
import { createOutboxRepository } from './outbox';
import { createPeopleRepository } from './people';
import { createReleaseNotesRepository } from './release-notes';
import { createRulesRepository } from './rules';
import { createSkillsRepository } from './skills';
import { createStatusHistoryRepository } from './status-history';
import { createStatusRepository } from './statuses';
import { createSyncStateRepository } from './sync-state';
import { createTimerRepository } from './timers';
import { createTriageRepository } from './triage';
import { createWorkedOnRepository } from './worked-on';
import { createWorklogDraftRepository } from './worklog-drafts';
import { createWorklogRepository } from './worklogs';

const FACTORIES = {
  activity: createActivityRepository,
  changeSets: (db: Database) => createChangeSetRepository(db),
  conversations: createConversationsRepository,
  decisions: createDecisionRepository,
  errorLog: createErrorLogRepository,
  inbox: createInboxRepository,
  issueDetails: createIssueDetailsRepository,
  issueLinks: createIssueLinkRepository,
  mentions: createMentionRepository,
  notifications: createNotificationRepository,
  outbox: createOutboxRepository,
  people: createPeopleRepository,
  releaseNotes: createReleaseNotesRepository,
  rules: createRulesRepository,
  skills: createSkillsRepository,
  statusHistory: createStatusHistoryRepository,
  statuses: createStatusRepository,
  syncState: createSyncStateRepository,
  timers: createTimerRepository,
  triage: createTriageRepository,
  workedOn: createWorkedOnRepository,
  worklogDrafts: createWorklogDraftRepository,
  worklogs: createWorklogRepository,
};

export type Repositories = {
  readonly [K in keyof typeof FACTORIES]: ReturnType<(typeof FACTORIES)[K]>;
};

const sets = new WeakMap<Database, Repositories>();

/**
 * This connection's repositories, each made the first time it's asked
 * for and shared after: one set of prepared statements per connection.
 */
export function repositoriesOf(db: Database): Repositories {
  const kept = sets.get(db);
  if (kept) return kept;
  const made: Partial<Record<keyof Repositories, unknown>> = {};
  const repositories = {} as Repositories;
  for (const name of Object.keys(FACTORIES) as (keyof Repositories)[]) {
    Object.defineProperty(repositories, name, {
      enumerable: true,
      get: () => (made[name] ??= FACTORIES[name](db)),
    });
  }
  sets.set(db, repositories);
  return repositories;
}
