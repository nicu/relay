import { isoDate } from '../../shared/calendar';
import { releaseLanes } from '../../shared/release-lanes';
// The read worker's queries (docs/data-layer.md › Read worker): main's own
// registry (data/queries.ts), built over the worker's read-only connection,
// answering only WORKER_QUERIES. What only main knows (preferences) comes
// as the context main sends; the rest is read from SQLite, as main reads it.

import {
  isWorkerQuery,
  WORKER_QUERIES,
  type WorkerQueryName,
} from '../../shared/data/read-worker';
import type { Database } from '../db/database';
import { createDecisionRepository } from '../db/decisions';
import { createInboxRepository } from '../db/inbox';
import { createIssueDetailsRepository } from '../db/issue-details';
import { createIssueLinkRepository } from '../db/issue-links';
import { createIssueRepository } from '../db/issues';
import { createNotificationRepository } from '../db/notifications';
import { createOutboxRepository } from '../db/outbox';
import { createPeopleRepository } from '../db/people';
import { createRulesRepository } from '../db/rules';
import { createSearchRepository } from '../db/search';
import { createSettings } from '../db/settings';
import { createStatusRepository } from '../db/statuses';
import { createStatusHistoryRepository } from '../db/status-history';
import { createSyncStateRepository } from '../db/sync-state';
import { createWorklogRepository } from '../db/worklogs';
import { createDecisionQueries } from '../data/decision-queries';
import { createSkillQueries } from '../data/skill-queries';
import { createSearchPageQueries } from '../data/search-queries';
import { createReleaseQueries } from '../data/release-queries';
import { createReleaseNotesRepository } from '../db/release-notes';
import { createQueries, type Queries } from '../data/queries';
import {
  findRichTextFields,
  findSprintField,
  findStartDateField,
  findStoryPointsFields,
} from '../jira/fields';
import { waitingMarkers } from '../sync/outbox-status';

/** What only main knows, sent whenever it changes. */
export interface ReadContext {
  /** "Keep history for", in ms. */
  keepFor: number;
}

export const DEFAULT_READ_CONTEXT: ReadContext = { keepFor: 30 * 86_400_000 };

/** A dependency only main's own registry has: never called here. */
const mainOnly = (name: string) => () => {
  throw new Error(`${name} is answered by main.`);
};

/**
 * The queries the worker answers, over `db` (read-only). Each read runs
 * what main's registry runs, on the same tables.
 */
export function createWorkerQueries(
  db: Database,
  context: () => ReadContext,
): Pick<Queries, WorkerQueryName> {
  const settings = createSettings(db);
  const issues = createIssueRepository(db);
  const people = createPeopleRepository(db);
  // The site's fields as main keeps them (`jira.fields`, sync/site-data.ts).
  const fields = () => settings.get('jira.fields') ?? [];
  const storyPointFields = () => findStoryPointsFields(fields());
  const search = createSearchRepository(db, {
    me: () => settings.get('jira.account') ?? null,
    richTextFields: () => findRichTextFields(fields()),
    now: () => Date.now(),
  });
  const decisions = createDecisionRepository(db);
  const core = createQueries({
    issues,
    releaseLaneKeys: () =>
      releaseLanes(
        settings.get('jira.versions') ?? {},
        settings.get('jira.releasedVersions') ?? {},
        isoDate(new Date()),
      ).map((lane) => lane.key),
    search,
    issueDetails: createIssueDetailsRepository(db),
    outbox: waitingMarkers(createOutboxRepository(db)),
    issueLinks: createIssueLinkRepository(db),
    worklogs: createWorklogRepository(db),
    statusHistory: createStatusHistoryRepository(db),
    syncState: createSyncStateRepository(db),
    inbox: mainOnly('inbox'),
    inboxEvents: createInboxRepository(db),
    rules: createRulesRepository(db),
    rulesService: new Proxy({} as never, { get: () => mainOnly('rules') }),
    statuses: createStatusRepository(db),
    notifications: createNotificationRepository(db),
    customFields: fields,
    sprintField: () => findSprintField(fields()),
    person: (id) => people.byId(id),
    people: () => people.all(),
    priorities: () => settings.get('jira.priorities') ?? [],
    linkTypes: () => settings.get('jira.linkTypes') ?? [],
    pointsField: (key) => {
      const candidates = storyPointFields();
      return issues.firstField(key, candidates) ?? candidates[0] ?? null;
    },
    storyPointFields,
    startDateField: () => findStartDateField(fields()),
    keepFor: () => context().keepFor,
    me: () => settings.get('jira.account')?.id ?? null,
    about: { version: '', buildDate: '', dbFile: '' },
    attachmentCache: mainOnly('attachmentCache'),
    clearSizes: mainOnly('clearSizes'),
  });
  // Besides main's core registry, the decision record's own read, the
  // Search page's and the Assistant's skills.
  const all = {
    ...core,
    ...createReleaseQueries({
      projectPage: core.projectPage,
      issueList: core.issueList,
      notes: createReleaseNotesRepository(db),
      allVersions: () => settings.get('jira.versions') ?? {},
      releasedVersions: () => settings.get('jira.releasedVersions') ?? {},
    }),
    ...createDecisionQueries({ decisions }),
    ...createSearchPageQueries({
      search,
      decisions,
    }),
    ...createSkillQueries({ db }),
  };
  return Object.fromEntries(
    WORKER_QUERIES.map((name) => [name, all[name]]),
  ) as Pick<Queries, WorkerQueryName>;
}

export { isWorkerQuery };
