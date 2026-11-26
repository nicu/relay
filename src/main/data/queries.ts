import { askText } from '../../shared/rules/text';
import { releaseKey } from '../../shared/release-readiness';
import type { Person } from '../../shared/data/models';
// Query implementations, by registry name. Shared by ipc/data (renderers) and,
// later, mcp/ (LLM apps): neither writes SQL or calls Jira itself.

import { openSprintDatesOf } from '../../shared/sprints';
import { statSync } from 'node:fs';
import { epicProgress, epicReleases } from '../../shared/epic';
import { projectSummary } from '../../shared/projects';
import { eventLevel, unreadCount } from '../../shared/data/inbox';
import { isNoiseChange } from '../../shared/inbox-text';
import type {
  Issue,
  IssueLinkType,
  Worklog,
  Snapshot,
} from '../../shared/data/models';
import {
  epicList,
  projectDoneList,
  projectList,
  releaseList,
  RELEASES_LIST,
  QUERY_TOPICS,
  type EpicChild,
  type IssueListView,
  type IssueFields,
  type QueryName,
  type QueryParams,
  type QueryResult,
} from '../../shared/data/queries';
import type { InboxRepository, StoredEvent } from '../db/inbox';
import { issueTimes, type IssueTimes } from '../../shared/issue-times';
import type { SearchPageQueryName } from './search-queries';
import type { IssueDetailsRepository } from '../db/issue-details';
import type { IssueLinkRepository } from '../db/issue-links';
import type { IssueRepository } from '../db/issues';
import type { NotificationRepository } from '../db/notifications';
import type { RulesRepository } from '../db/rules';
import type { StatusRepository } from '../db/statuses';
import type { RulesService } from '../rules/service';
import type { SyncStateRepository } from '../db/sync-state';
import type { SearchRepository } from '../db/search';
import type { WorklogRepository } from '../db/worklogs';
import {
  historyKeys,
  type StatusHistoryRepository,
} from '../db/status-history';
import { projectEpicRows } from '../db/project-epics';
import { topics } from '../../shared/data/topics';
import type { ClearDataTarget } from '../../shared/settings';
import type { SiteField } from '../../shared/jira-site';
import type { BuiltInbox } from './inbox';
import { mergeLinks } from './links';
import type { Outbox } from '../sync/outbox';
import type { EditableField } from '../../shared/data/mutations';
import type { SyncMarkers } from '../../shared/data/outbox';
import { DEFAULT_LINK_TYPES } from '../../shared/issue-relations';
import {
  rawFields,
  nameOf,
  assigneeOf,
  namesOf,
  stringsOf,
  timeOf,
  fieldDayOf,
  pointsOf,
  estimateOf,
  pullRequestOf,
  relatedOf,
  sprintOf,
} from './derive/issue-fields';
import { clampLimit, pageOf } from '../../shared/data/params';

export type Queries = {
  [Q in QueryName]: (params: QueryParams<Q>) => QueryAnswer<Q>;
};

/**
 * A query's answer: now, from SQLite; Triage's suggestions (read in slices,
 * so main's thread isn't held) and the handover later.
 */
export type QueryAnswer<Q extends QueryName> = Q extends LaterQueryName
  ? Promise<Snapshot<QueryResult<Q>>>
  : Snapshot<QueryResult<Q>>;

/** The queries answered later. */
export type LaterQueryName = 'handover' | 'triageSuggestions';

/**
 * The Assistant's queries, implemented in their own files
 * (skill-queries.ts, conversation-queries.ts, field-queries.ts,
 * field-suggestion-queries.ts) and
 * composed with these in main.ts.
 */
export type AssistantQueryName =
  | 'skills'
  | 'conversations'
  | 'conversation'
  | 'issueRichFields'
  | 'richTextFields'
  | 'issueFieldAssistant';

export type CoreQueries = Omit<
  Queries,
  | AssistantQueryName
  | 'activity'
  | 'workedOn'
  | 'worklogDrafts'
  | 'worklogDraft'
  | 'worklogDraftsStatus'
  | 'standup'
  | 'standupIssues'
  | 'errors'
  | 'captures'
  | 'changeSets'
  | 'decisions'
  | 'mcpRequests'
  | 'releaseReadiness'
  | 'releasePage'
  | 'releases'
  | 'releaseLanes'
  | SearchPageQueryName
  | 'issueMentions'
  | LaterQueryName
>;

export function createQueries(deps: {
  issues: IssueRepository;
  /** The Releases page's releases, by key (`releaseLanes`): its list's lists. */
  releaseLaneKeys: () => readonly string[];
  search: SearchRepository;
  issueDetails: IssueDetailsRepository;
  /** Changes not in Jira yet: the pending and failed markers rows carry. */
  outbox: Pick<Outbox, 'markers' | 'issuePending' | 'worklogMarkers'>;
  issueLinks: IssueLinkRepository;
  worklogs: WorklogRepository;
  /** Issues' status changes from Jira's changelogs (`statusHistory`). */
  statusHistory: StatusHistoryRepository;
  syncState: SyncStateRepository;
  inbox: () => BuiltInbox;
  inboxEvents: InboxRepository;
  rules: RulesRepository;
  rulesService: RulesService;
  statuses: StatusRepository;
  notifications: NotificationRepository;
  /** The site's custom fields, once looked up. */
  customFields: () => SiteField[];
  /** The site's sprint custom field, once looked up. */
  sprintField: () => string | null;
  /** Someone the app has seen, by account id. */
  person: (id: string) => Person | null;
  /** Everyone the app has seen. */
  people: () => Person[];
  /** The site's priorities (kept for offline). */
  priorities: () => { id: string; name: string }[];
  /** The site's issue link types (kept for offline). */
  linkTypes: () => IssueLinkType[];
  /** The story points field an issue uses, once the site's are known. */
  pointsField: (key: string) => string | null;
  /** The site's story points custom fields, once looked up. */
  storyPointFields: () => string[];
  /** The site's "Start date" custom field, once looked up. */
  startDateField: () => string | null;
  /** "Keep history for", in ms: how far back an issue's activity goes. */
  keepFor: () => number;
  /** The signed-in user's account id. */
  me: () => string | null;
  about: { version: string; buildDate: string; dbFile: string };
  /** What the attachment cache holds on disk. */
  attachmentCache: () => { bytes: number; files: number };
  /** What each Clear data choice would free, in bytes. */
  clearSizes: () => Record<ClearDataTarget, number>;
}): CoreQueries {
  const { issues, worklogs, syncState } = deps;
  const synced = (topic: Parameters<typeof syncState.get>[0]) =>
    syncState.get(topic).lastSyncedAt;
  // Stored events on one issue within the keep window, with their levels.
  // Older ones kept for open Inbox items stay out, as before.
  // Comments with their sync markers: a comment not in Jira yet, or refused.
  const commentsOf = (key: string) => {
    const markers = deps.outbox.markers(key);
    return deps.issueDetails
      .comments(key)
      .map((comment) => ({ ...comment, ...markers.get(comment.id) }));
  };
  // The status picker's choices: the workflow's from here when read and no
  // move is waiting (they'd be from the old status), else the project's.
  const statusChoicesOf = (issue: Issue, waiting: boolean) => {
    const transitions = waiting
      ? null
      : deps.issueDetails.transitions(issue.key);
    const choices = transitions ?? deps.statuses.ofProject(issue.projectKey);
    return choices.filter((status) => status.id !== issue.status.id);
  };
  // An issue's worklogs (everyone's), with the markers of the user's waiting ones.
  const worklogsOf = (key: string) => {
    const markers = deps.outbox.worklogMarkers();
    return deps.issueDetails
      .worklogs(key)
      .map((worklog) => ({ ...worklog, ...markers.get(worklog.id) }));
  };
  // Worklogs with a change not in Jira carry its markers.
  const withWorklogMarkers = (list: Worklog[]) => {
    const markers = deps.outbox.worklogMarkers();
    if (markers.size === 0) return list;
    return list.map((worklog) => ({ ...worklog, ...markers.get(worklog.id) }));
  };
  // Issues with a status or assignee change not in Jira carry its markers.
  const withPending = (list: Issue[]) => {
    const pending = deps.outbox.issuePending();
    if (pending.size === 0) return list;
    return list.map((issue) =>
      pending.has(issue.key)
        ? { ...issue, pendingFields: pending.get(issue.key) }
        : issue,
    );
  };
  const issueSync = (issue: Issue) => {
    const markers = deps.outbox.markers(issue.key);
    const status = markers.get('status');
    const pointsField = deps.pointsField(issue.key);
    const fields: Partial<Record<EditableField, SyncMarkers>> = {};
    for (const field of [
      'summary',
      'description',
      'labels',
      'duedate',
      'priority',
      'reporter',
      'fixVersions',
    ] as const) {
      const marker = markers.get(field);
      if (marker) fields[field] = marker;
    }
    const points = pointsField ? markers.get(pointsField) : undefined;
    if (points) fields.points = points;
    const epic = markers.get('parent');
    if (epic) fields.epic = epic;
    const sprintField = deps.sprintField();
    const sprint = sprintField ? markers.get(sprintField) : undefined;
    if (sprint) fields.sprint = sprint;
    const startField = deps.startDateField();
    const start = startField ? markers.get(startField) : undefined;
    if (start) fields.startDate = start;
    return {
      statusChoices: statusChoicesOf(issue, !!status),
      pendingFields: { status, assignee: markers.get('assignee'), fields },
      priorityChoices: deps.priorities(),
      linkTypes:
        deps.linkTypes().length > 0
          ? deps.linkTypes()
          : [...DEFAULT_LINK_TYPES],
      epicChoices:
        issue.parent || issue.type === 'Epic'
          ? []
          : issues.epicsOf(issue.projectKey),
      canSprint: !!sprintField && !issue.parent && issue.type !== 'Epic',
      hasStartDate: !!startField,
    };
  };
  // An issue's fields as shown, from its stored row and raw payload.
  const fieldsOf = (
    found: NonNullable<ReturnType<IssueRepository['withRaw']>>,
  ): IssueFields => {
    const key = found.issue.key;
    const fields = rawFields(found.raw);
    return {
      issue: found.issue,
      assignee: assigneeOf(fields.assignee, deps.me()),
      priority: nameOf(fields.priority),
      sprint: sprintOf(fields, deps.sprintField()),
      reporter: assigneeOf(fields.reporter, deps.me()),
      fixVersions: namesOf(fields.fixVersions),
      labels: stringsOf(fields.labels),
      components: namesOf(fields.components),
      startDate: fieldDayOf(fields[deps.startDateField() ?? '']),
      dueDate: fieldDayOf(fields.duedate),
      estimate: estimateOf(fields, deps.storyPointFields()),
      related: relatedOf(fields, {
        stored: (other) => issues.row(other),
        markers: deps.outbox.markers(key),
      }),
      points: (() => {
        const field = deps.pointsField(key);
        if (!field) return null;
        const value = fields[field];
        return {
          value:
            typeof value === 'number' && Number.isFinite(value) ? value : null,
        };
      })(),
      ...issueSync(found.issue),
    };
  };
  // `related` shows each linked issue as the app holds it now.
  const linkedTopics = (shown: IssueFields | null | undefined) =>
    shown?.related.map((item) => topics.issue(item.key));
  const activityOf = (key: string) =>
    deps.inboxEvents
      .issueEvents(key, Date.now() - deps.keepFor())
      .filter(({ event }) => !isNoiseChange(event))
      .map(({ event, decided }) => ({ ...event, ...eventLevel(decided) }));
  // The issue page's links: added in the app and attached in Jira. Links in
  // its description or comments aren't listed: out of context they say
  // nothing.
  const linksOf = (key: string) =>
    mergeLinks({
      local: deps.issueLinks.list(key),
      jira: deps.issueDetails.remoteLinks(key),
    });
  const fileSize = (file: string) => {
    try {
      return statSync(file).size;
    } catch {
      return 0;
    }
  };
  // An epic page's rows: what its bar, burn-up and Gantt read from each
  // issue's payload.
  const childrenOf = (
    rows: readonly { issue: Issue; raw: unknown }[],
  ): EpicChild[] => {
    const pointFields = deps.storyPointFields();
    const sprintField = deps.sprintField();
    const me = deps.me();
    const developments = deps.issueDetails.developments(
      rows.map((row) => row.issue.key),
    );
    const pending = deps.outbox.issuePending();
    return rows.map(({ issue, raw }): EpicChild => {
      const fields = rawFields(raw);
      return {
        ...issue,
        pendingFields: pending.get(issue.key),
        points: pointsOf(fields, pointFields),
        assignee: assigneeOf(fields.assignee, me),
        fixVersions: namesOf(fields.fixVersions),
        pullRequest: pullRequestOf(developments.get(issue.key) ?? null),
        resolvedAt: timeOf(fields.resolutiondate),
        startDate: fieldDayOf(fields[deps.startDateField() ?? '']),
        dueDate: fieldDayOf(fields.duedate),
        sprint: sprintField ? openSprintDatesOf(fields[sprintField]) : {},
      };
    });
  };
  return {
    issueList: (params) => {
      // A project's or a release's issues are anyone's: each carries its
      // assignee's name and face, for the page's people filter.
      const me = deps.me();
      const anyones = (view: IssueListView) =>
        issues.listWithRaw(view).map(({ issue, raw }) => ({
          ...issue,
          assignee: assigneeOf(rawFields(raw).assignee, me),
        }));
      // The Releases page: its releases' lists, each issue once.
      const fromLanes = () => {
        const seen = new Set<string>();
        return deps
          .releaseLaneKeys()
          .flatMap((key) => anyones(releaseList(key)))
          .filter((issue) => !seen.has(issue.key) && !!seen.add(issue.key));
      };
      const list =
        params.view === RELEASES_LIST
          ? fromLanes()
          : params.view.startsWith(projectList('')) ||
              params.view.startsWith(releaseList(''))
            ? anyones(params.view)
            : issues.list(params.view);
      const keys = list.map((issue) => issue.key);
      // Each one's pull request, for the Has PR filter.
      const developments = deps.issueDetails.developments(keys);
      // Its start date where the site has one, for the Calendar's spans.
      const startField = deps.startDateField();
      const starts = startField
        ? issues.textField(keys, startField)
        : new Map<string, string>();
      // Its fix versions, for the Release filter.
      const versions = issues.fixVersions(keys);
      return {
        data: withPending(
          list.map((issue) => {
            const pullRequest = pullRequestOf(
              developments.get(issue.key) ?? null,
            );
            const startDate = fieldDayOf(starts.get(issue.key));
            const fixVersions = versions.get(issue.key);
            return {
              ...issue,
              ...(pullRequest ? { pullRequest } : {}),
              ...(startDate ? { startDate } : {}),
              ...(fixVersions?.length ? { fixVersions } : {}),
            };
          }),
        ),
        syncedAt: syncState.get(QUERY_TOPICS.issueList(params)).lastSyncedAt,
        // The Releases page reads again when the versions do.
        ...(params.view === RELEASES_LIST && {
          dependsOn: [topics.releases()],
        }),
      };
    },
    inbox: (params) => {
      const { ruleNames, items, snoozed, clearedToday } = deps.inbox();
      return {
        data: {
          ruleNames,
          items,
          unread: unreadCount(items),
          snoozed,
          clearedToday,
        },
        syncedAt: syncState.get(QUERY_TOPICS.inbox(params)).lastSyncedAt,
      };
    },
    // The read's own topic (`search`), as every query's.
    // Ranked, so `limit` alone: one more read says whether more match.
    searchIssues: (params) => {
      const limit = clampLimit(params.limit, 8, 50);
      return {
        data: pageOf(deps.search.search(params.text, limit + 1), limit),
        syncedAt: synced(QUERY_TOPICS.searchIssues(params)),
      };
    },
    findIssues: (params) => {
      const limit = clampLimit(params.limit, 8, 50);
      return {
        data: pageOf(deps.search.find(params.text, limit + 1), limit),
        syncedAt: null,
      };
    },
    comments: (filter) => ({
      data: deps.search.comments(filter),
      syncedAt: synced(QUERY_TOPICS.comments(filter)),
    }),
    person: ({ id }) => ({ data: deps.person(id), syncedAt: null }),
    people: () => ({ data: deps.people(), syncedAt: null }),
    worklogs: (params) => ({
      data: withWorklogMarkers(worklogs.week(params.week)),
      syncedAt: syncState.get(QUERY_TOPICS.worklogs(params)).lastSyncedAt,
    }),
    worklog: ({ id }) => {
      const row = worklogs.row(id);
      return {
        data: row
          ? (withWorklogMarkers(worklogs.week(row.week)).find(
              (worklog) => worklog.id === id,
            ) ?? null)
          : null,
        syncedAt: null,
        ...(row ? { dependsOn: [topics.worklogs(row.week)] } : {}),
      };
    },
    rules: (params) => {
      return {
        data: {
          rules: deps.rules.list().map((rule) => ({ rule })),
          runs: deps.rules.runs(20),
        },
        syncedAt: synced(QUERY_TOPICS.rules(params)),
      };
    },
    ruleAsks: () => {
      // An Assistant draft's ask waits in Inbox; a Jira change in the review.
      const asks = deps.rules.openAsks().filter((ask) => !ask.review);
      const names = new Map(deps.rules.list().map((r) => [r.id, r.name]));
      const issues = deps.issues.byKeys(asks.map((ask) => ask.issueKey));
      return {
        data: asks.map((ask) => ({
          id: ask.id,
          ruleId: ask.ruleId,
          ruleName: names.get(ask.ruleId) ?? '',
          issueKey: ask.issueKey,
          issueSummary: issues.get(ask.issueKey)?.summary ?? '',
          action: ask.action,
          text: askText(ask.action),
          createdAt: ask.createdAt,
        })),
        syncedAt: null,
      };
    },
    ruleRuns: (params) => {
      const limit = clampLimit(params.limit, 10, 50);
      return {
        data: pageOf(
          deps.rules.ruleRuns(params.id, limit + 1, params.before),
          limit,
        ),
        syncedAt: synced(QUERY_TOPICS.ruleRuns(params)),
      };
    },
    // When each issue became the user's and went into progress, from its
    // stored events (shared/issue-times.ts decides). Read only: the worker
    // answers it.
    issueTimes: (params) => {
      const keys = Array.isArray(params.keys)
        ? params.keys.filter((key): key is string => typeof key === 'string')
        : [];
      const found = issues.byKeys(keys);
      const history = new Map<string, StoredEvent[]>();
      for (const event of deps.inboxEvents.historyOf([...found.keys()]))
        history.set(event.issueKey, [
          ...(history.get(event.issueKey) ?? []),
          event,
        ]);
      const statuses = new Map(
        deps.statuses
          .all()
          .map((project) => [project.projectKey, project.statuses]),
      );
      const me = deps.me();
      const data: Record<string, IssueTimes> = {};
      for (const [key, issue] of found)
        data[key] = issueTimes({
          issue,
          events: history.get(key) ?? [],
          statuses: statuses.get(issue.projectKey) ?? [],
          me,
        });
      return { data, syncedAt: synced(QUERY_TOPICS.issueTimes(params)) };
    },
    projectStatuses: (params) => ({
      data: deps.statuses.all(),
      syncedAt: synced(QUERY_TOPICS.projectStatuses(params)),
    }),
    notifications: (params) => {
      const limit = clampLimit(params.limit, 200, 1000);
      return {
        data: pageOf(deps.notifications.list(limit + 1, params.before), limit),
        syncedAt: synced(QUERY_TOPICS.notifications(params)),
      };
    },
    issueActivity: (params) => ({
      data: activityOf(params.key),
      syncedAt: synced(QUERY_TOPICS.issueActivity(params)),
    }),
    issueDetails: (params) => {
      const found = issues.withRaw(params.key);
      const details = deps.issueDetails.details(params.key);
      const description = details?.description ?? null;
      const shown = found && fieldsOf(found);
      return {
        data:
          found && shown
            ? {
                ...shown,
                description,
                comments: commentsOf(params.key),
                attachments: deps.issueDetails.attachments(params.key),
                worklogs: worklogsOf(params.key),
                activity: activityOf(params.key),
                detailsSyncedAt: details?.syncedAt ?? null,
                links: linksOf(params.key),
                development: deps.issueDetails.development(params.key),
                seenAt: found.seenAt,
                descriptionAdf: details?.adf ?? null,
              }
            : null,
        syncedAt: synced(QUERY_TOPICS.issueDetails(params)),
        dependsOn: linkedTopics(shown),
      };
    },
    issueFields: (params) => {
      const found = issues.withRaw(params.key);
      const shown = found ? fieldsOf(found) : null;
      return {
        data: shown,
        syncedAt: synced(QUERY_TOPICS.issueFields(params)),
        dependsOn: linkedTopics(shown),
      };
    },
    releaseRoadmap: (params) => {
      const list = releaseList(releaseKey(params.release));
      const children = childrenOf(issues.listWithRaw(list));
      const byEpic = new Map<string, EpicChild[]>();
      for (const child of children) {
        if (!child.epic) continue;
        byEpic.set(child.epic.key, [
          ...(byEpic.get(child.epic.key) ?? []),
          child,
        ]);
      }
      const read = synced(topics.list(list)) !== null;
      const epics = [...byEpic.keys()]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        .flatMap((key) => {
          const row = issues.withRaw(key);
          if (!row) return [];
          const [epic] = childrenOf([row]);
          return [{ epic, children: byEpic.get(key) ?? [], synced: read }];
        });
      return {
        data: { children, epics },
        syncedAt: synced(QUERY_TOPICS.releaseRoadmap(params)),
      };
    },
    epicPage: (params) => {
      const children = childrenOf(issues.listWithRaw(epicList(params.key)));
      return {
        data: {
          children,
          progress: epicProgress(children),
          releases: epicReleases(children),
        },
        syncedAt: synced(QUERY_TOPICS.epicPage(params)),
      };
    },
    // Its issues' status changes, as read for the burn-up's status line.
    statusHistory: (params) => ({
      data: deps.statusHistory.of(historyKeys(issues, params.list)),
      syncedAt: synced(QUERY_TOPICS.statusHistory(params)),
    }),
    projectPage: (params) => {
      // Its own list, each of its epics' (all their issues, where its own
      // has only the recent done ones) and its done issues, older ones too.
      const own = issues.listWithRaw(projectList(params.key));
      const done = issues.listWithRaw(projectDoneList(params.key));
      const epicRows = projectEpicRows(issues, params.key);
      const epicsByKey = new Map(
        childrenOf(epicRows).map((epic) => [epic.key, epic]),
      );
      const epics = [...epicsByKey.values()].map((epic) => {
        const list = epicList(epic.key);
        return {
          epic,
          children: childrenOf(issues.listWithRaw(list)),
          synced: synced(topics.list(list)) !== null,
        };
      });
      return {
        data: projectSummary(
          [
            ...childrenOf(own),
            ...childrenOf(done),
            ...epics.flatMap((entry) => entry.children),
          ],
          epics,
        ),
        syncedAt: synced(QUERY_TOPICS.projectPage(params)),
        dependsOn: [
          topics.list('epics'),
          ...epics.map(({ epic }) => topics.list(epicList(epic.key))),
        ],
      };
    },
    settingsInfo: (params) => {
      const { about } = deps;
      const rules = deps.rules.list();
      const test = deps.rulesService.testInUse();
      return {
        data: {
          version: about.version,
          buildDate: about.buildDate,
          dbSize: fileSize(about.dbFile) + fileSize(`${about.dbFile}-wal`),
          attachmentCache: deps.attachmentCache(),
          clearSizes: deps.clearSizes(),
          lastSync: synced(topics.inbox()),
          issueCount: issues.count('involved'),
          ruleCount: rules.length,
          rulesOn: rules.filter((rule) => rule.enabled).length,
          fields: deps.customFields(),
          testField: test.field,
          testTemplate: test.template,
        },
        syncedAt: synced(QUERY_TOPICS.settingsInfo(params)),
      };
    },
  };
}

export function runQuery<Q extends QueryName>(
  queries: Queries,
  query: Q,
  params: QueryParams<Q>,
): QueryAnswer<Q> {
  return (queries[query] as (p: QueryParams<Q>) => QueryAnswer<Q>)(params);
}
