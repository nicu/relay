// The read worker's queries (docs/data-layer.md › Read worker): main's own
// registry (data/queries.ts), built over the worker's read-only connection,
// answering only WORKER_QUERIES. What only main knows (preferences) comes
// as the context main sends; the rest is read from SQLite, as main reads it.

import { SYNC_WINDOW } from '../../shared/settings';
import {
  isWorkerQuery,
  WORKER_QUERIES,
  type WorkerQueryName,
} from '../../shared/data/read-worker';
import type { Database } from '../db/database';
import { createIssueRepository } from '../db/issues';
import { createMcpRequestRepository } from '../db/mcp-requests';
import { repositoriesOf } from '../db/repositories';
import { createSearchRepository } from '../db/search';
import { createSettings } from '../db/settings';
import { createQueries, type Queries } from '../data/queries';
import { createStoredQueries, queryDepsFrom } from '../data/stored-queries';
import {
  findRichTextFields,
  findSprintField,
  findStartDateField,
  findStoryPointsFields,
} from '../jira/fields';
import { waitingMarkers } from '../sync/outbox-status';

/** What only main knows, sent whenever it changes. */
export interface ReadContext {
  /** How far back an issue's Jira events are kept (`SYNC_WINDOW`), in ms. */
  keepFor: number;
}

export const DEFAULT_READ_CONTEXT: ReadContext = { keepFor: SYNC_WINDOW };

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
  const repositories = repositoriesOf(db);
  const issues = createIssueRepository(db);
  const { people } = repositories;
  // The site's fields as main keeps them (`jira.fields`, sync/site-data.ts).
  const fields = () => settings.get('jira.fields') ?? [];
  const storyPointFields = () => findStoryPointsFields(fields());
  const richTextFields = () => findRichTextFields(fields());
  const search = createSearchRepository(db, {
    me: () => settings.get('jira.account') ?? null,
    richTextFields,
    now: () => Date.now(),
  });
  const outbox = waitingMarkers(repositories.outbox);
  const core = createQueries({
    issues,
    releaseLaneKeys: queryDepsFrom(settings).releaseLaneKeys,
    search,
    issueDetails: repositories.issueDetails,
    outbox,
    issueLinks: repositories.issueLinks,
    worklogs: repositories.worklogs,
    statusHistory: repositories.statusHistory,
    syncState: repositories.syncState,
    inbox: mainOnly('inbox'),
    inboxEvents: repositories.inbox,
    rules: repositories.rules,
    rulesService: new Proxy({} as never, { get: () => mainOnly('rules') }),
    statuses: repositories.statuses,
    notifications: repositories.notifications,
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
  });
  // Besides main's core registry, the reads both registries compose.
  const all = {
    ...core,
    ...createStoredQueries({
      db,
      settings,
      core,
      search,
      richTextFields,
      outbox,
      requests: createMcpRequestRepository(db),
      errors: repositories.errorLog,
    }),
  };
  return Object.fromEntries(
    WORKER_QUERIES.map((name) => [name, all[name]]),
  ) as Pick<Queries, WorkerQueryName>;
}

export { isWorkerQuery };
