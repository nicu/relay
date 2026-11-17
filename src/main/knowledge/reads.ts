// Reads that used to run on main's thread and held every window while they
// did (docs/data-layer.md › Load log): Triage's suggestions, the
// handover My work shows, and Search's Related by meaning. They read many stored issues,
// their events and comments, and product knowledge's links, so they run
// here, in product knowledge's reader process, beside the link index: its
// answers are local calls, not trips to main. Main sends what only it knows
// with each call (`OffMainContext`).

import type { WorkCalendar } from '../../shared/calendar';
import type { Snapshot } from '../../shared/data/models';
import type { QueryParams, QueryResult } from '../../shared/data/queries';
import type { KnowledgeQueries } from '../data/knowledge-queries';
import type { Queries } from '../data/queries';
import { closeToBest, RELATED_ISSUES } from '../../shared/search-page';
import { createHandoverQueries } from '../data/handover-queries';
import { createTriageQueries } from '../data/triage-queries';
import type { Database } from '../db/database';
import { createInboxRepository } from '../db/inbox';
import { createIssueDetailsRepository } from '../db/issue-details';
import { createIssueRepository } from '../db/issues';
import { createPeopleRepository } from '../db/people';
import { createTriageRepository } from '../db/triage';
import type { NearestPassages } from './meaning';

/** The reads answered here instead of on main. */
export const OFF_MAIN_READS = [
  'triageSuggestions',
  'handover',
  'searchRelated',
] as const;
export type OffMainRead = (typeof OFF_MAIN_READS)[number];

/** What only main knows, sent with each call. */
export interface OffMainContext {
  /** The user's account id, when connected. */
  me: string | null;
  now: number;
  /** The projects the user follows (`projects.followed`). */
  followed: string[];
  /** Working days and days off, the calendar feed's too. */
  calendar: WorkCalendar;
}

const now = <T>(data: Snapshot<T>) => Promise.resolve(data);

/**
 * The off-main reads over the app's database (`db`) and the reader's own
 * knowledge queries. `context` is the call's, set before each one: the
 * reader answers one call at a time.
 */
export function createOffMainReads(db: Database, knowledge: KnowledgeQueries) {
  let context: OffMainContext = {
    me: null,
    now: 0,
    followed: [],
    calendar: { workingDays: [1, 2, 3, 4, 5], daysOff: [] },
  };
  const issues = createIssueRepository(db);
  const inbox = createInboxRepository(db);
  const details = createIssueDetailsRepository(db);
  const people = createPeopleRepository(db);
  const triage = createTriageRepository(db);
  // Search by meaning while the call's account has its model, else none.
  let nearest: NearestPassages | null = null;
  const me = () => context.me;
  const clock = () => context.now;

  const triageQueries = createTriageQueries({
    triage,
    links: (keys) => triage.links(keys),
    mentions: (keys) => triage.mentions(keys),
    // The followed projects' open epics: the sidebar's, and any stored.
    openEpics: () => {
      const listed = issues
        .list('epics')
        .filter(
          (epic) =>
            epic.status.category !== 'done' &&
            context.followed.includes(epic.projectKey),
        )
        .map((epic) => ({ key: epic.key, summary: epic.summary }));
      const seen = new Set(listed.map((epic) => epic.key));
      return [
        ...listed,
        ...triage
          .openEpics(context.followed)
          .filter((epic) => !seen.has(epic.key)),
      ];
    },
    people: () => people.all(),
    me,
    now: clock,
    related: (keys) => now(knowledge.knowledgeRelated({ keys })),
    fileAuthors: (groups) => now(knowledge.knowledgeFileAuthors({ groups })),
    meaning: () => nearest,
  });

  const handoverQueries = createHandoverQueries({
    issues,
    events: inbox,
    details,
    issueCode: (key) => now(knowledge.knowledgeIssueCode({ key })),
    calendar: () => context.calendar,
    me,
    person: (id) => people.byId(id),
  });

  // Search's Related by meaning: summaries near the query, with the model.
  const relatedQueries: Pick<Queries, 'searchRelated'> = {
    searchRelated: async ({ text, limit }) => {
      const syncedAt = null;
      if (!nearest) return { data: { issues: [], meaning: false }, syncedAt };
      const near = closeToBest(
        await nearest
          .issuesNear(text, Math.min(Math.max(limit ?? RELATED_ISSUES, 1), 50))
          .catch(() => []),
      );
      const byKey = issues.byKeys(near.map((one) => one.key));
      return {
        data: {
          issues: near.flatMap((one) => {
            const issue = byKey.get(one.key);
            return issue ? [{ issue, similarity: one.similarity }] : [];
          }),
          meaning: true,
        },
        syncedAt,
      };
    },
  };

  const reads = { ...triageQueries, ...handoverQueries, ...relatedQueries };
  return {
    /**
     * Answers one read with main's context, and search by meaning when the
     * reader has an embedding model (`meaning`, else words alone).
     */
    answer<R extends OffMainRead>(
      read: R,
      params: QueryParams<R>,
      call: OffMainContext,
      meaning: NearestPassages | null = null,
    ): Promise<Snapshot<QueryResult<R>>> {
      context = call;
      nearest = meaning;
      return (
        reads[read] as (
          params: QueryParams<R>,
        ) => Promise<Snapshot<QueryResult<R>>>
      )(params);
    },
  };
}
