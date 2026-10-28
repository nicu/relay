// Query implementations, by registry name. Shared by ipc/data (renderers) and,
// later, mcp/ (LLM apps): neither writes SQL or calls Jira itself.

import { openSprintDatesOf, openSprintOf } from '../jira/sprints';
import { statSync } from 'node:fs';
import { formatDuration } from '../../shared/calendar';
import { epicProgress, epicReleases } from '../../shared/epic';
import { eventLevel } from '../../shared/data/inbox';
import { isNoiseChange } from '../../shared/inbox-text';
import type {
  Issue,
  IssueDevelopment,
  IssueLinkType,
  Worklog,
  RelatedIssue,
  Snapshot,
  StatusCategory,
} from '../../shared/data/models';
import {
  epicList,
  QUERY_TOPICS,
  type EpicChild,
  type QueryName,
  type QueryParams,
  type QueryResult,
} from '../../shared/data/queries';
import type { InboxRepository } from '../db/inbox';
import type { IssueDetailsRepository } from '../db/issue-details';
import type { IssueLinkRepository } from '../db/issue-links';
import type { IssueRepository, IssueRow } from '../db/issues';
import type { NotificationRepository } from '../db/notifications';
import type { RulesRepository } from '../db/rules';
import type { StatusRepository } from '../db/statuses';
import type { RulesService } from '../rules/service';
import type { SyncStateRepository } from '../db/sync-state';
import type { SearchRepository } from '../db/search';
import type { WorklogRepository } from '../db/worklogs';
import { topics } from '../../shared/data/topics';
import type { ClearDataTarget } from '../../shared/settings';
import type { SiteField } from '../jira';
import type { BuiltInbox } from './inbox';
import { mergeLinks, textLinks } from './links';
import type { Outbox } from '../sync/outbox';
import type { EditableField } from '../../shared/data/mutations';
import type { SyncMarkers } from '../../shared/data/outbox';
import {
  DEFAULT_LINK_TYPES,
  isBlocksType,
  relationWords,
} from '../../shared/issue-relations';

export type Queries = {
  [Q in QueryName]: (params: QueryParams<Q>) => Snapshot<QueryResult<Q>>;
};

/**
 * The Assistant's queries, implemented in their own files
 * (recipe-queries.ts, conversation-queries.ts, field-queries.ts,
 * field-suggestion-queries.ts) and
 * composed with these in main.ts.
 */
export type AssistantQueryName =
  | 'recipes'
  | 'conversations'
  | 'conversation'
  | 'issueConversation'
  | 'turnTimings'
  | 'issueRichFields'
  | 'richTextFields'
  | 'issueFieldAssistant';

/** Mail's queries (mail-queries.ts), composed in main.ts. */
export type MailQueryName =
  | 'mailThreads'
  | 'mailThread'
  | 'mailIntakePreview'
  | 'issueMailThreads';

export type CoreQueries = Omit<
  Queries,
  | AssistantQueryName
  | MailQueryName
  | 'mailThreadFacts'
  | 'mailMessageFacts'
  | 'analyzerPreview'
  | 'activity'
  | 'worklogDrafts'
  | 'worklogDraftsStatus'
>;

export function createQueries(deps: {
  issues: IssueRepository;
  search: SearchRepository;
  issueDetails: IssueDetailsRepository;
  /** Changes not in Jira yet: the pending and failed markers rows carry. */
  outbox: Pick<Outbox, 'markers' | 'issuePending' | 'worklogMarkers'>;
  issueLinks: IssueLinkRepository;
  worklogs: WorklogRepository;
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
  /** The Jira site's address, whose own links aren't listed as web links. */
  siteUrl: () => string | null;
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
    const choices =
      transitions ??
      deps.statuses
        .all()
        .filter((project) => project.projectKey === issue.projectKey)
        .flatMap((project) => project.statuses);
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
        ? { ...issue, pending: pending.get(issue.key) }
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
      pending: { status, assignee: markers.get('assignee'), fields },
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
  const activityOf = (key: string) => {
    const levels = deps.rules.levels();
    const since = Date.now() - deps.keepFor();
    return deps.inboxEvents
      .events()
      .filter(
        (event) =>
          event.issueKey === key && event.at >= since && !isNoiseChange(event),
      )
      .map((event) => ({ ...event, ...eventLevel(levels.get(event.id)) }));
  };
  // The issue page's links: added in the app, attached in Jira, and found in
  // the description and comments (not Jira's own pages or files).
  const linksOf = (key: string, description: string | null) => {
    const site = deps.siteUrl();
    const skipHosts = [MEDIA_HOST, ...(site ? [new URL(site).hostname] : [])];
    return mergeLinks({
      local: deps.issueLinks.list(key),
      jira: deps.issueDetails.remoteLinks(key),
      text: textLinks(
        [
          description ?? '',
          ...deps.issueDetails.comments(key).map((comment) => comment.body),
        ],
        skipHosts,
      ),
    });
  };
  const fileSize = (file: string) => {
    try {
      return statSync(file).size;
    } catch {
      return 0;
    }
  };
  return {
    issueList: (params) => {
      const list = issues.list(params.view);
      // Each one's pull request, for the Has PR filter.
      const developments = deps.issueDetails.developments(
        list.map((issue) => issue.key),
      );
      return {
        data: withPending(
          list.map((issue) => {
            const pullRequest = pullRequestOf(
              developments.get(issue.key) ?? null,
            );
            return pullRequest ? { ...issue, pullRequest } : issue;
          }),
        ),
        syncedAt: syncState.get(QUERY_TOPICS.issueList(params)).lastSyncedAt,
      };
    },
    inbox: (params) => {
      const { ruleNames, items, snoozed, clearedToday } = deps.inbox();
      return {
        data: { ruleNames, items, snoozed, clearedToday },
        syncedAt: syncState.get(QUERY_TOPICS.inbox(params)).lastSyncedAt,
      };
    },
    searchIssues: ({ text, limit }) => ({
      data: deps.search.search(text, Math.min(limit ?? 8, 50)),
      syncedAt: syncState.get(QUERY_TOPICS.issueList({ view: 'assigned' }))
        .lastSyncedAt,
    }),
    findIssues: ({ text, limit }) => ({
      data: deps.search.find(text, Math.min(limit ?? 8, 50)),
      syncedAt: null,
    }),
    worklogs: (params) => ({
      data: withWorklogMarkers(worklogs.week(params.week)),
      syncedAt: syncState.get(QUERY_TOPICS.worklogs(params)).lastSyncedAt,
    }),
    rules: (params) => {
      return {
        data: {
          rules: deps.rules.list().map((rule) => ({ rule })),
          runs: deps.rules.runs(20),
        },
        syncedAt: synced(QUERY_TOPICS.rules(params)),
      };
    },
    ruleRuns: (params) => ({
      data: deps.rules.ruleRuns(params.id, Math.min(params.limit ?? 10, 50)),
      syncedAt: synced(QUERY_TOPICS.ruleRuns(params)),
    }),
    projectStatuses: (params) => ({
      data: deps.statuses.all(),
      syncedAt: synced(QUERY_TOPICS.projectStatuses(params)),
    }),
    notifications: (params) => ({
      data: deps.notifications.list(Math.min(params.limit ?? 200, 1000)),
      syncedAt: synced(QUERY_TOPICS.notifications(params)),
    }),
    issueActivity: (params) => ({
      data: activityOf(params.key),
      syncedAt: synced(QUERY_TOPICS.issueActivity(params)),
    }),
    issueDetails: (params) => {
      const found = issues.withRaw(params.key);
      const details = deps.issueDetails.details(params.key);
      const fields = rawFields(found?.raw);
      const description = details?.description ?? null;
      return {
        data: found
          ? {
              issue: found.issue,
              description,
              comments: commentsOf(params.key),
              attachments: deps.issueDetails.attachments(params.key),
              worklogs: worklogsOf(params.key),
              activity: activityOf(params.key),
              detailsSyncedAt: details?.syncedAt ?? null,
              assignee: assigneeOf(fields.assignee, deps.me()),
              priority: nameOf(fields.priority),
              sprint: sprintOf(fields, deps.sprintField()),
              reporter: assigneeOf(fields.reporter, deps.me()),
              fixVersions: namesOf(fields.fixVersions),
              labels: stringsOf(fields.labels),
              components: namesOf(fields.components),
              startDate: dayOf(fields[deps.startDateField() ?? '']),
              dueDate: dayOf(fields.duedate),
              estimate: estimateOf(fields, deps.storyPointFields()),
              related: relatedOf(fields, {
                stored: (key) => issues.row(key),
                markers: deps.outbox.markers(params.key),
              }),
              links: linksOf(params.key, description),
              development: deps.issueDetails.development(params.key),
              seenAt: found.seenAt,
              descriptionAdf: details?.adf ?? null,
              points: (() => {
                const field = deps.pointsField(params.key);
                if (!field) return null;
                const value = fields[field];
                return {
                  value:
                    typeof value === 'number' && Number.isFinite(value)
                      ? value
                      : null,
                };
              })(),
              ...issueSync(found.issue),
            }
          : null,
        syncedAt: synced(QUERY_TOPICS.issueDetails(params)),
      };
    },
    epicPage: (params) => {
      const pointFields = deps.storyPointFields();
      const sprintField = deps.sprintField();
      const me = deps.me();
      const rows = issues.listWithRaw(epicList(params.key));
      const developments = deps.issueDetails.developments(
        rows.map((row) => row.issue.key),
      );
      const pending = deps.outbox.issuePending();
      const children = rows.map(({ issue, raw }): EpicChild => {
        const fields = rawFields(raw);
        return {
          ...issue,
          pending: pending.get(issue.key),
          points: pointsOf(fields, pointFields),
          assignee: assigneeOf(fields.assignee, me),
          fixVersions: namesOf(fields.fixVersions),
          pullRequest: pullRequestOf(developments.get(issue.key) ?? null),
          resolvedAt: timeOf(fields.resolutiondate),
          startDate: dayOf(fields[deps.startDateField() ?? '']),
          dueDate: dayOf(fields.duedate),
          sprint: sprintField ? openSprintDatesOf(fields[sprintField]) : {},
        };
      });
      return {
        data: {
          children,
          progress: epicProgress(children),
          releases: epicReleases(children),
        },
        syncedAt: synced(QUERY_TOPICS.epicPage(params)),
      };
    },
    settingsInfo: (params) => {
      const { about } = deps;
      const keys = new Set(issues.list('involved').map((issue) => issue.key));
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
          issueCount: keys.size,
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

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The `fields` object of a raw Jira issue payload. */
function rawFields(raw: unknown): Fields {
  return isObject(raw) && isObject(raw.fields) ? raw.fields : {};
}

const nameOf = (value: unknown): string | undefined =>
  isObject(value) && typeof value.name === 'string' && value.name
    ? value.name
    : undefined;

function assigneeOf(value: unknown, me: string | null) {
  if (!isObject(value) || typeof value.accountId !== 'string') return undefined;
  const avatars = isObject(value.avatarUrls) ? value.avatarUrls : {};
  const avatar = avatars['48x48'];
  return {
    id: value.accountId,
    name: typeof value.displayName === 'string' ? value.displayName : 'Unknown',
    avatarUrl: typeof avatar === 'string' ? avatar : undefined,
    isMe: me !== null && value.accountId === me,
  };
}

/** Atlassian's media store: where attachments and pasted images live. */
const MEDIA_HOST = 'api.media.atlassian.com';

const namesOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).flatMap((item) => nameOf(item) ?? []);

const stringsOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).filter(
    (item): item is string => typeof item === 'string' && item !== '',
  );

/** A date field's day (`2026-11-14`), from a date or a date-time value. */
/** A Jira date-time as epoch ms. */
const timeOf = (value: unknown): number | undefined => {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? at : undefined;
};

const dayOf = (value: unknown): string | undefined =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)
    ? value.slice(0, 10)
    : undefined;

/** Story points, from whichever of the site's points fields has a value. */
function pointsOf(fields: Fields, pointFields: string[]): number | undefined {
  for (const field of pointFields) {
    const points = fields[field];
    if (typeof points === 'number' && Number.isFinite(points)) return points;
  }
  return undefined;
}

/** Story points ("3 points"), else the original estimate ("2h"). */
function estimateOf(fields: Fields, pointFields: string[]): string | undefined {
  const points = pointsOf(fields, pointFields);
  if (points !== undefined) {
    const shown = Number(points.toFixed(2));
    return `${shown} ${shown === 1 ? 'point' : 'points'}`;
  }
  const seconds = fields.timeoriginalestimate;
  return typeof seconds === 'number' && seconds > 0
    ? formatDuration(seconds)
    : undefined;
}

/** The open (else first listed) pull request's number, `#1493`. */
function pullRequestOf(dev: IssueDevelopment | null): string | undefined {
  const pr =
    dev?.pullRequests.find((p) => p.status === 'open') ?? dev?.pullRequests[0];
  if (!pr) return undefined;
  return pr.id.startsWith('#') ? pr.id : `#${pr.id}`;
}

const CATEGORIES: Record<string, StatusCategory> = {
  new: 'new',
  indeterminate: 'indeterminate',
  done: 'done',
};

/** A linked issue as Jira nests it (`{ key, fields: { summary, status, issuetype } }`). */
function relatedRef(value: unknown, relation: string): RelatedIssue | null {
  if (!isObject(value) || typeof value.key !== 'string') return null;
  const fields = isObject(value.fields) ? value.fields : {};
  const status = isObject(fields.status) ? fields.status : {};
  const category = isObject(status.statusCategory)
    ? status.statusCategory.key
    : undefined;
  const type =
    isObject(fields.issuetype) && typeof fields.issuetype.name === 'string'
      ? fields.issuetype.name
      : undefined;
  return {
    key: value.key,
    summary: typeof fields.summary === 'string' ? fields.summary : '',
    type,
    status: {
      id: typeof status.id === 'string' ? status.id : '',
      name: typeof status.name === 'string' ? status.name : 'Unknown',
      category: CATEGORIES[String(category)] ?? 'indeterminate',
    },
    relation,
  };
}

/**
 * The parent (unless it's the epic, shown on its own), subtasks, then Jira
 * issue links worded from this issue's side. An issue the app holds shows
 * as stored (its status may have moved since this one was read); a link
 * not in Jira yet carries its sync marker.
 */
function relatedOf(
  fields: Fields,
  {
    stored,
    markers,
  }: {
    stored: (key: string) => IssueRow | null;
    markers: Map<string, SyncMarkers>;
  },
): RelatedIssue[] {
  const related: RelatedIssue[] = [];
  const parent = fields.parent;
  const parentType =
    isObject(parent) &&
    isObject(parent.fields) &&
    isObject(parent.fields.issuetype)
      ? parent.fields.issuetype
      : {};
  if (parentType.hierarchyLevel !== 1 && parentType.name !== 'Epic') {
    const ref = relatedRef(parent, 'Parent');
    if (ref) related.push(ref);
  }
  for (const subtask of Array.isArray(fields.subtasks) ? fields.subtasks : []) {
    const ref = relatedRef(subtask, 'Subtask');
    if (ref) related.push(ref);
  }
  for (const link of Array.isArray(fields.issuelinks)
    ? fields.issuelinks
    : []) {
    if (!isObject(link)) continue;
    const type = isObject(link.type) ? link.type : {};
    const name = typeof type.name === 'string' ? type.name : 'Linked';
    const inward = !!link.inwardIssue;
    const ref = inward
      ? relatedRef(link.inwardIssue, relationWords(type.inward, name))
      : relatedRef(link.outwardIssue, relationWords(type.outward, name));
    if (!ref) continue;
    const id = typeof link.id === 'string' ? link.id : undefined;
    const blocks = isBlocksType({
      name,
      inward: typeof type.inward === 'string' ? type.inward : undefined,
      outward: typeof type.outward === 'string' ? type.outward : undefined,
    });
    related.push({
      ...ref,
      ...(id ? { linkId: id, ...markers.get(id) } : {}),
      ...(blocks
        ? { blocking: inward ? ('by' as const) : ('blocks' as const) }
        : {}),
    });
  }
  // As the app holds them now.
  return related.map((item) => {
    const row = stored(item.key);
    if (!row) return item;
    return {
      ...item,
      summary: row.summary || item.summary,
      type: row.issue_type || item.type,
      status: {
        id: row.status_id || item.status.id,
        name: row.status_name || item.status.name,
        category: CATEGORIES[row.status_category] ?? item.status.category,
      },
    };
  });
}

/** The open sprint's name (active, else future); none: the backlog. */
function sprintOf(fields: Fields, field: string | null): string | undefined {
  return (field && openSprintOf(fields[field])?.name) || undefined;
}

/** Runs a query by name with its params. */
export function runQuery<Q extends QueryName>(
  queries: Pick<Queries, Q>,
  query: Q,
  params: QueryParams<Q>,
): Snapshot<QueryResult<Q>> {
  return (queries[query] as (p: QueryParams<Q>) => Snapshot<QueryResult<Q>>)(
    params,
  );
}
